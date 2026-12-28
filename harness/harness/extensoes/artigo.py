"""Bloco artigo: destaques pelo texto das páginas, para seminários.

O modelo nunca informa página nem retângulo: ele diz o trecho (uma seção, como "resumo", ou uma frase
do artigo) e o harness acha as linhas no texto que o editor gravou ao importar o PDF.
"""

import copy
import json
import re
import unicodedata

from ..estilos import funcao

TIPOS = ('artigo',)
PALAVRAS = r'\b(artigo|paper|semin[aá]rio|pdf)\b'
# Pedido sobre o artigo pula os caminhos curtos do agente: só as ferramentas daqui leem o texto dele.
EXISTENTE = re.compile(r'\b(artigo|paper|semin[aá]rio)\b|\b(destaqu|destac|realc|grif)\w*[^.]*'
                       r'\b(resumo|abstract|introdu|m[eé]todo|result|discuss|conclus|refer[eê]ncia)', re.I)
MAXIMO = 3  # o mesmo limite do estúdio do editor (MAX_DESTAQUES_ESTUDIO)

# nome mostrado -> (como o pedido chama, como o título aparece no artigo)
SECOES = {
    'Resumo': (r'resumo|abstract', r'abstract|resumo|summary|resumen'),
    'Introdução': (r'introducao', r'introduction|introducao'),
    'Trabalhos relacionados': (r'trabalhos relacionados|revisao (da literatura|bibliografica)|referencial teorico',
                               r'related works?|background|trabalhos relacionados|revisao (da literatura|bibliografica)|'
                               r'referencial teorico|fundamentacao teorica|literature review'),
    'Método': (r'metodos?|metodologia|materiais e metodos',
               r'(materials? and )?methods?|methodology|(materiais e )?metodos?|metodologia|proposed (method|approach)'),
    'Resultados': (r'resultados?', r'(experimental )?results?|resultados?|experiments?|experimentos|avaliacao|evaluation'),
    'Discussão': (r'discussao', r'discussion|discussao'),
    'Conclusão': (r'conclusao|conclusoes|consideracoes finais',
                  r'conclusions?|concluding remarks|conclusao|conclusoes|consideracoes finais'),
    'Referências': (r'referencias|bibliografia', r'references|referencias|bibliography|bibliografia'),
}
ROTEIRO = ('Resumo', 'Introdução', 'Método', 'Resultados', 'Conclusão')
_NUMERO = r'^(?:(?:\d+(?:\.\d+)*|[ivx]+)[.)]?\s+)?'
_DEPOIS = r'(?:\s+(?:and|e)\s+[a-z ]{3,20})?'
_SEM_TEXTO = ('As páginas deste artigo não têm o texto gravado (vieram de imagem ou de uma importação antiga). '
              'Peça ao professor para importar o PDF de novo no editor, ou para marcar o trecho lá.')

_S, _I, _N = {'type': 'string'}, {'type': 'integer'}, {'type': 'number'}
_LS, _LI = {'type': 'array', 'items': _S}, {'type': 'array', 'items': _I}
_BLOCO = {'type': 'string', 'description': 'id do bloco artigo; vazio = o do slide atual'}

FERRAMENTAS = [
    funcao('ver_artigo', 'Seções, páginas e destaques de um artigo. Com secao, o texto dela, para você ler antes de '
           'escrever sobre o artigo. Com procurar, as linhas que contêm o texto (no idioma do artigo). Se o professor '
           'só pedir um resumo ou uma explicação, sem citar slide, leia e responda em texto, sem criar nem mudar blocos.',
           {'bloco': _BLOCO, 'secao': _S, 'procurar': _S}),
    funcao('destacar_no_artigo', 'Destaca trechos do artigo: nome de seção (resumo, introdução, método, resultados, '
           'conclusão) ou uma frase copiada do texto, no idioma do artigo. No máximo %d por bloco.' % MAXIMO,
           {'trechos': _LS, 'legendas': {**_LS, 'description': 'frase curta para cada trecho, na mesma ordem'},
            'substituir': {'type': 'boolean', 'description': 'apaga os destaques que já existem'}, 'bloco': _BLOCO},
           ['trechos']),
    funcao('arrumar_destaques', 'Ordena, remove ou legenda destaques que já existem, pelos números deles (1, 2, 3).',
           {'ordem': {**_LI, 'description': 'os números atuais na ordem nova'}, 'remover': _LI,
            'legendas': {**_LS, 'description': 'uma por destaque, na ordem; "" apaga'}, 'bloco': _BLOCO}),
    funcao('configurar_artigo', 'Visual e reprodução do artigo. Informe só o que mudar.',
           {'estilo': {**_S, 'enum': ['lente', 'marcador', 'recortado', 'dossie']},
            'entorno': {**_S, 'enum': ['transparente', 'claro', 'nogueira', 'escuro', 'laboratorio', 'editorial',
                                       'engenharia', 'cartografia', 'pesquisador', 'eletronica', 'historia',
                                       'quimica', 'arquitetura']},
            'zoom': {**_N, 'description': '0.5 a 2.5'}, 'desfoque': {**_N, 'description': '0 a 20'},
            'por_etapas': {'type': 'boolean'}, 'passo_inicial': _I, 'titulo': _S, 'bloco': _BLOCO}),
    funcao('seminario_do_artigo', 'Monta o seminário: um slide por seção do artigo, já com a página certa destacada.',
           {'partes': {**_LS, 'description': 'seções; vazio = %s' % ', '.join(ROTEIRO)}, 'bloco': _BLOCO}),
]


def _erro(mensagem):
    raise ValueError(mensagem)


def _simples(texto):
    texto = unicodedata.normalize('NFKD', str(texto))  # também desfaz ligaduras como "ﬁ"
    return ' '.join(''.join(c for c in texto if unicodedata.category(c) != 'Mn').lower().split())


# --- leitura ------------------------------------------------------------------

def _bloco(projeto, ident=None):
    if ident:
        slide, bloco = projeto._bloco(ident)
    else:
        todos = [(s, b) for s in projeto.slides for b in s['blocos'] if b['T'] == 'artigo']
        atuais = [(s, b) for s, b in todos if s['i'] == projeto.atual]
        achados = atuais or todos
        if not achados:
            _erro('A apresentação não tem artigo. O professor precisa criar o bloco Artigo e importar o PDF no editor.')
        if len(achados) > 1:
            _erro('Há mais de um artigo. Informe bloco: %s.' % ', '.join(b['i'] for _, b in achados))
        slide, bloco = achados[0]
    if bloco['T'] != 'artigo':
        _erro('O bloco %s não é um artigo.' % bloco['i'])
    if not bloco['d'].get('paginas'):
        _erro('O artigo ainda não tem páginas. O professor precisa importar o PDF no editor.')
    return slide, bloco


def _linhas(dados):
    """(índice da página, linha) de todo o artigo, na ordem de leitura."""
    linhas = [(n, l) for n, p in enumerate(dados.get('paginas', [])) for l in p.get('linhas') or []]
    if not linhas:
        _erro(_SEM_TEXTO)
    return linhas


def _altura_comum(linhas):
    alturas = sorted(l['a'] for _, l in linhas)
    return alturas[len(alturas) // 2]


def _titulo_de(texto):
    """O nome da seção se a linha for o título dela (ou começar com ele, como em "Abstract—...")."""
    f = _simples(texto)
    for nome, (_, titulo) in SECOES.items():
        if re.fullmatch(r'%s(?:%s)%s\s*[:.]?' % (_NUMERO, titulo, _DEPOIS), f) \
                or re.match(r'(?:%s)\s*[:—–.-]\s*\S' % titulo, f):
            return nome
    return None


def _fim_de_secao(linha, comum):
    texto = linha['t'].strip()
    if _titulo_de(texto) or re.match(r'(keywords?|palavras[- ]chave|index terms)\b', _simples(texto)):
        return True
    numerado = re.match(r'(\d{1,2}(\.\d{1,2})*\.?|[IVX]+\.)\s+[A-ZÀ-Ý]', texto)
    return len(texto) < 70 and not texto.endswith(('.', ',', ';', '-')) and (
        bool(numerado) or linha['a'] > comum * 1.18)


def _coluna(linhas, inicio, fim=None, comum=0.0):
    """Índices seguidos a partir de `inicio` que continuam na mesma página e coluna."""
    pagina, primeira = linhas[inicio]
    indices, esquerda, direita, anterior = [inicio], primeira['x'], primeira['x'] + primeira['l'], primeira
    for i in range(inicio + 1, len(linhas)):
        n, l = linhas[i]
        if fim is not None and i > fim:
            break
        salto = l['y'] - anterior['y']
        if n != pagina or salto < -anterior['a'] * 0.5 or salto > max(anterior['a'], l['a']) * 4 \
                or l['x'] > direita or l['x'] + l['l'] < esquerda:
            break
        if fim is None and _fim_de_secao(l, comum):
            break
        indices.append(i)
        esquerda, direita, anterior = min(esquerda, l['x']), max(direita, l['x'] + l['l']), l
    return indices


def _secoes(linhas):
    """nome -> (índices das linhas na primeira coluna, se continua depois)."""
    comum, achadas = _altura_comum(linhas), {}
    for i, (_, linha) in enumerate(linhas):
        nome = _titulo_de(linha['t'])
        if not nome or nome in achadas:
            continue
        indices = _coluna(linhas, i, comum=comum)
        # Título sozinho no pé da coluna: o corpo começa na linha seguinte.
        if len(indices) == 1 and i + 1 < len(linhas) and len(linha['t']) < 60 and not _titulo_de(linhas[i + 1][1]['t']):
            indices = _coluna(linhas, i + 1, comum=comum)
        depois = indices[-1] + 1
        continua = depois < len(linhas) and not _fim_de_secao(linhas[depois][1], comum)
        achadas[nome] = (indices, continua)
    return achadas


def _procurar(linhas, frase):
    """Índices (primeiro, último) das linhas onde a frase aparece, ignorando acentos e hifenização."""
    partes, donos = [], []
    for i, (_, linha) in enumerate(linhas):
        texto = _simples(linha['t'])
        if partes and partes[-1].endswith('- '):
            partes[-1] = partes[-1][:-2]
            del donos[-1:]
        elif partes:
            donos.append(i)
        parte = texto + ' '
        partes.append(parte)
        donos.extend([i] * len(texto))
    inteiro = ''.join(partes)
    alvo = _simples(frase).strip(' ."\'“”')
    posicao = inteiro.find(alvo) if len(alvo) >= 3 else -1
    if posicao >= 0:
        return donos[posicao], donos[posicao + len(alvo) - 1]
    # Sem a frase exata: o trecho de até três linhas que tem quase todas as palavras dela.
    palavras = {p for p in re.findall(r'\w+', alvo) if len(p) > 3}
    if len(palavras) < 3:
        return None
    melhor, nota = None, 0.0
    for tamanho in (1, 2, 3):  # a menor janela que serve
        for i in range(len(linhas)):
            janela = linhas[i:i + tamanho]
            if janela[0][0] != janela[-1][0]:
                continue
            tem = set(re.findall(r'\w+', _simples(' '.join(l['t'] for _, l in janela))))
            valor = len(palavras & tem) / len(palavras)
            if valor > nota + 1e-9:
                melhor, nota = (i, i + len(janela) - 1), valor
    return melhor if nota >= 0.75 else None


def _area(linhas, indices):
    ls = [linhas[i][1] for i in indices]
    x = max(0.0, min(l['x'] for l in ls) - 0.008)
    y = max(0.0, min(l['y'] for l in ls) - 0.004)
    direita = min(1.0, max(l['x'] + l['l'] for l in ls) + 0.008)
    base = min(1.0, max(l['y'] + l['a'] for l in ls) + 0.004)
    x, y = round(x, 4), round(y, 4)
    return {'x': x, 'y': y, 'largura': round(max(direita - x, 0.001), 4), 'altura': round(max(base - y, 0.001), 4)}


def _secao_pedida(trecho):
    f = re.sub(r'^(?:(?:o|a|os|as|secao|parte|de|da|do)\s+)+', '', _simples(trecho).strip(' .'))
    return next((nome for nome, (pedido, titulo) in SECOES.items() if re.fullmatch(r'(?:%s)|(?:%s)' % (pedido, titulo), f)),
                None)


def _resolver(linhas, secoes, trecho):
    """(índices das linhas, nome ou None, aviso) do trecho pedido."""
    nome = _secao_pedida(trecho)
    if nome in secoes:
        indices, continua = secoes[nome]
        return indices, nome, ' (só o começo: continua na outra coluna ou página)' if continua else ''
    achado = None if nome else _procurar(linhas, trecho)
    if not achado:
        _erro('Não achei "%s" no texto do artigo. Seções encontradas: %s. Use uma delas ou copie uma frase do artigo '
              '(ver_artigo com procurar).' % (str(trecho)[:80], ', '.join(secoes) or 'nenhuma'))
    primeiro, ultimo = achado
    indices = _coluna(linhas, primeiro, fim=ultimo)
    return indices, None, ' (só a parte na primeira coluna)' if indices[-1] < ultimo else ''


# --- mudanças -----------------------------------------------------------------

def _ordenados(dados):
    pares = list(enumerate(dados.get('destaques') or []))
    pares.sort(key=lambda p: (p[1].get('ordem') or p[0] + 1, p[0]))
    return [d for _, d in pares]


def _gravar(dados, destaques):
    dados['destaques'] = [{**d, 'ordem': n} for n, d in enumerate(destaques, 1)]
    if dados.get('passoInicial', 0) > len(destaques):
        dados['passoInicial'] = len(destaques)


def _novo_destaque(destaques, linhas, indices, dados, legenda):
    usados = {d['id'] for d in destaques}
    n = 1
    while 'dest-%d' % n in usados:
        n += 1
    novo = {'id': 'dest-%d' % n, 'pagina': dados['paginas'][linhas[indices[0]][0]]['id'],
            'area': _area(linhas, indices)}
    if str(legenda or '').strip():
        novo['legenda'] = ' '.join(str(legenda).split())[:160]
    return novo


def _lista(valor, nome):
    if isinstance(valor, str) and valor.strip().startswith('['):
        try:
            valor = json.loads(valor)
        except ValueError:
            pass
    if isinstance(valor, (str, int)):
        valor = [valor]
    if valor is not None and not isinstance(valor, list):
        _erro('%s precisa ser uma lista.' % nome)
    return valor


def _destacar(projeto, args):
    _, bloco = _bloco(projeto, args.get('bloco'))
    dados = bloco['d']
    trechos = _lista(args.get('trechos'), 'trechos')
    legendas = _lista(args.get('legendas'), 'legendas') or []
    linhas = _linhas(dados)
    secoes = _secoes(linhas)
    destaques = [] if args.get('substituir') in (True, 'true', 'sim') else _ordenados(dados)
    ditos = []
    for i, trecho in enumerate(trechos):
        indices, nome, aviso = _resolver(linhas, secoes, trecho)
        novo = _novo_destaque(destaques, linhas, indices, dados, legendas[i] if i < len(legendas) else nome)
        if any(d['pagina'] == novo['pagina'] and d['area'] == novo['area'] for d in destaques):
            ditos.append('%s já estava destacado' % (nome or '"%s"' % str(trecho)[:40]))
            continue
        destaques.append(novo)
        ditos.append('%d: %s na página %d%s' % (len(destaques), nome or '"%s..."' % linhas[indices[0]][1]['t'][:40],
                                                linhas[indices[0]][0] + 1, aviso))
    if len(destaques) > MAXIMO:
        _erro('Cada bloco artigo tem no máximo %d destaques, e ficariam %d. Use substituir=true, remova com '
              'arrumar_destaques ou faça um slide por parte com seminario_do_artigo.' % (MAXIMO, len(destaques)))
    _gravar(dados, destaques)
    return 'Destaques do bloco %s: %s.' % (bloco['i'], '; '.join(ditos))


def _arrumar(projeto, args):
    _, bloco = _bloco(projeto, args.get('bloco'))
    destaques = _ordenados(bloco['d'])
    total = len(destaques)

    def numeros(nome):
        try:
            lista = [int(n) for n in _lista(args.get(nome), nome) or []]
        except (TypeError, ValueError):
            _erro('%s precisa ser uma lista de números.' % nome)
        if any(not 1 <= n <= total for n in lista):
            _erro('Os destaques deste artigo vão de 1 a %d.' % total)
        return lista

    ordem, remover, legendas = numeros('ordem'), set(numeros('remover')), _lista(args.get('legendas'), 'legendas')
    if not ordem and not remover and legendas is None:
        _erro('Informe ordem, remover ou legendas.')
    if ordem and sorted(ordem) != list(range(1, total + 1)):
        _erro('ordem precisa ter cada número de 1 a %d uma vez.' % total)
    destaques = [destaques[n - 1] for n in ordem or range(1, total + 1) if n not in remover]
    if legendas is not None:
        if len(legendas) > len(destaques):
            _erro('Há %d destaques e vieram %d legendas.' % (len(destaques), len(legendas)))
        for destaque, legenda in zip(destaques, legendas):
            destaque.pop('legenda', None)
            if str(legenda).strip():
                destaque['legenda'] = ' '.join(str(legenda).split())[:160]
    _gravar(bloco['d'], destaques)
    return 'O artigo ficou com %d destaque(s).' % len(destaques)


def _configurar(projeto, args):
    _, bloco = _bloco_de_visual(projeto, args.pop('bloco', None))
    campos = {'estilo': 'estilo', 'entorno': 'entorno', 'zoom': 'zoom', 'desfoque': 'desfoque',
              'por_etapas': 'porEtapas', 'passo_inicial': 'passoInicial', 'titulo': 'titulo'}
    estranhos = [k for k in args if k not in campos]
    if estranhos or not args:
        _erro('Informe o que mudar: %s.' % ', '.join(campos))
    for nome, valor in args.items():
        if nome in ('zoom', 'desfoque', 'passo_inicial'):
            try:
                valor = float(str(valor).replace(',', '.'))
            except ValueError:
                _erro('%s precisa ser um número.' % nome)
            valor = int(valor) if valor.is_integer() else valor
        elif nome == 'por_etapas':
            valor = valor in (True, 'true', 'sim')
        elif nome != 'titulo':
            valor = _simples(valor)
        bloco['d'][campos[nome]] = valor
    return 'Artigo do bloco %s ajustado.' % bloco['i']


def _bloco_de_visual(projeto, ident):
    """O visual pode ser ajustado antes de o PDF ser importado."""
    try:
        return _bloco(projeto, ident)
    except ValueError:
        achados = [(s, b) for s in projeto.slides for b in s['blocos']
                   if b['T'] == 'artigo' and ident in (None, b['i'])]
        if len(achados) != 1:
            raise
        return achados[0]


def _seminario(projeto, args):
    from .. import blocos  # tardio: blocos importa as extensões

    _, origem = _bloco(projeto, args.get('bloco'))
    dados = origem['d']
    linhas = _linhas(dados)
    secoes = _secoes(linhas)
    pedidas = _lista(args.get('partes'), 'partes')
    partes, faltam = [], []
    for parte in pedidas or ROTEIRO:
        nome = _secao_pedida(parte)
        if nome in secoes:
            partes.append(nome)
        else:
            faltam.append(nome or str(parte)[:40])
    partes = list(dict.fromkeys(partes))
    if not partes:
        _erro('Não achei no texto essas seções. Seções encontradas: %s.' % (', '.join(secoes) or 'nenhuma; use '
              'destacar_no_artigo com uma frase de cada parte'))
    projeto.trava = None  # o seminário cria slides, e foi isso que se pediu
    feitos = []
    for nome in partes:
        indices, continua = secoes[nome]
        pagina = copy.deepcopy(dados['paginas'][linhas[indices[0]][0]])
        novo = {k: copy.deepcopy(v) for k, v in dados.items() if k not in ('paginas', 'destaques', 'passoInicial')}
        novo['paginas'] = [pagina]
        _gravar(novo, [_novo_destaque([], linhas, indices, dados, nome)])
        slide = projeto._criar_slide(nome)
        trecho = ' '.join(linhas[i][1]['t'] for i in indices)
        slide['d']['notes'] = 'Trecho do artigo (página %d): %s%s' % (
            linhas[indices[0]][0] + 1, trecho[:600], '...' if continua or len(trecho) > 600 else '')
        bloco = {'i': projeto._novo_id(), 'T': 'artigo', 'd': novo}
        slide['blocos'].append(bloco)
        blocos._encaixar(slide, bloco)
        feitos.append('%s (página %d)' % (nome, linhas[indices[0]][0] + 1))
    aviso = ' Não achei: %s.' % ', '.join(faltam) if faltam and pedidas else ''
    return 'Seminário montado, um slide por parte: %s. O trecho de cada um está nas notas.%s' % (', '.join(feitos), aviso)


def _ver(projeto, args):
    _, bloco = _bloco(projeto, args.get('bloco'))
    dados = bloco['d']
    paginas = dados['paginas']
    saida = ['Artigo %s (bloco %s), %d página(s).' % (json.dumps(dados.get('titulo') or 'sem título', ensure_ascii=False),
                                                      bloco['i'], len(paginas))]
    numero = {p['id']: n for n, p in enumerate(paginas, 1)}
    linhas = [(n, l) for n, p in enumerate(paginas) for l in p.get('linhas') or []]
    for n, d in enumerate(_ordenados(dados), 1):
        saida.append('Destaque %d: página %d%s' % (n, numero[d['pagina']],
                     ', legenda "%s"' % d['legenda'] if d.get('legenda') else ''))
    if not linhas:
        return '\n'.join(saida + [_SEM_TEXTO])
    if args.get('secao'):
        secoes = _secoes(_linhas(dados))
        nome = _secao_pedida(args['secao'])
        if nome not in secoes:
            _erro('Não achei a seção "%s". Seções: %s.' % (args['secao'], ', '.join(secoes) or 'nenhuma'))
        indices, continua = secoes[nome]
        texto = ' '.join(linhas[i][1]['t'] for i in indices)
        saida.append('%s (página %d): %s%s' % (nome, linhas[indices[0]][0] + 1, texto[:1500],
                                              ' [continua]' if continua or len(texto) > 1500 else ''))
    elif args.get('procurar'):
        alvo = _simples(args['procurar'])
        achadas = [(n, l) for n, l in linhas if alvo in _simples(l['t'])][:8]
        saida += ['p%d: %s' % (n + 1, l['t'][:110]) for n, l in achadas] or ['Nenhuma linha com esse texto.']
    else:
        saida.append('Seções: %s.' % (', '.join('%s (p%d)' % (nome, linhas[i[0]][0] + 1)
                     for nome, (i, _) in _secoes(linhas).items()) or 'nenhuma reconhecida'))
    return '\n'.join(saida)


_COMANDOS = {'ver_artigo': _ver, 'destacar_no_artigo': _destacar, 'arrumar_destaques': _arrumar,
             'configurar_artigo': _configurar, 'seminario_do_artigo': _seminario}


def executar(projeto, nome, args):
    return _COMANDOS[nome](projeto, args)


def atalho(frase, tipos_presentes):
    """(ferramenta, args) para os pedidos que não deixam dúvida, sem o modelo; senão None."""
    if 'artigo' not in tipos_presentes:
        return None
    f = _simples(frase).strip(' .!')
    f = re.sub(r'^(?:por favor,? )?|,? por favor$', '', f)
    if re.fullmatch(r'(?:faca|fazer|monte|montar|crie|criar|prepare|gere) (?:um |o )?seminario'
                    r'(?: (?:com|sobre|a partir d)(?:e|o)? ?(?:este|esse|o)? ?(?:artigo|paper|pdf))?', f):
        return 'seminario_do_artigo', {}
    achado = re.fullmatch(r'(?:destaque|destacar|realce|marque|grife) (.+?)(?: (?:n|d)(?:o|este|esse) (?:artigo|paper))?', f)
    if not achado:
        return None
    pedidos = [p for p in re.split(r'\s*(?:,|\be\b)\s*', achado[1]) if p]
    nomes = [_secao_pedida(p) for p in pedidos]
    return ('destacar_no_artigo', {'trechos': nomes}) if nomes and all(nomes) else None
