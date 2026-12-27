"""Perguntas sobre a apresentação que o próprio arquivo responde, sem modelo.

Contar, listar e localizar é trabalho de código: o modelo pequeno erra ou inventa. Quando a pergunta
não é de um destes assuntos, `responder` devolve None e a conversa segue para o modelo.
"""
import re
import unicodedata

_PERGUNTA = (r'^(quant|quais|qual|tem\b|ha\b|existe|onde|list[ae]|mostr[ae]|me (diga|mostre|liste)|'
             r'(eu )?quero (saber|ver))|\?$')
# Pedidos de opinião ou de redação são do modelo, mesmo que citem "atividade" ou "nota".
_DO_MODELO = r'\b(resum|expli|sugir|sugest|melhor|reescrev|simplific|encurt|como (posso|faco|melhorar)|por que)'
_TIPOS = [(r'tabelas?', 'tabela', 'tabela'), (r'grafos?\b', 'grafos', 'grafo'), (r'listas?\b', 'lista', 'lista'),
          (r'caixas?\b', 'caixa', 'caixa de destaque'), (r'(formulas?|equac)', 'equacao', 'fórmula'),
          (r'codigos?\b', 'codigo', 'código'), (r'(figuras?|imagens|imagem)\b', 'figura', 'figura'),
          (r'videos?\b', 'video', 'vídeo'), (r'linhas? do tempo', 'timeline', 'linha do tempo'),
          (r'citac', 'citacao', 'citação'), (r'paragrafos?\b', 'texto', 'parágrafo')]
_MODALIDADES = {'quiz': 'quiz', 'votacao': 'votação', 'resposta-aberta': 'resposta aberta',
                'sequencia-grafo': 'sequência no grafo'}
_MAXIMO = 15


def _simples(texto):
    return ''.join(c for c in unicodedata.normalize('NFD', str(texto).lower()) if unicodedata.category(c) != 'Mn')


def _numeros(lista):
    """"o slide 3" ou "os slides 1, 4 e 9"."""
    nums = [str(n) for n in lista]
    if len(nums) == 1:
        return 'o slide ' + nums[0]
    resto = len(nums) - 40
    if resto > 0:
        return 'os slides %s e mais %d' % (', '.join(nums[:40]), resto)
    return 'os slides %s e %s' % (', '.join(nums[:-1]), nums[-1])


def _linhas(cabeca, itens):
    if len(itens) > _MAXIMO:
        itens = itens[:_MAXIMO] + ['Há mais %d além destes.' % (len(itens) - _MAXIMO)]
    return '\n'.join([cabeca] + ['- ' + i for i in itens])


def _atividades(slides):
    return [(s['n'], b['d']) for s in slides for b in s['blocos'] if b['T'] == 'atividade']


def _notas(slides, f, citado, atual):
    com = [s for s in slides if str(s['d'].get('notes') or '').strip()]
    if citado or re.search(r'\b(deste|neste|desse|nesse) slide\b', f):
        s = slides[(citado or atual) - 1]
        nota = str(s['d'].get('notes') or '').strip()
        return 'Notas do slide %d: %s' % (s['n'], nota) if nota else 'O slide %d não tem notas do apresentador.' % s['n']
    if not com:
        return 'Nenhum dos %d slides tem notas do apresentador.' % len(slides)
    if re.search(r'\b(sem|nao tem|falta)', f):
        faltam = [s['n'] for s in slides if s not in com]
        return 'Estão sem notas %s.' % _numeros(faltam) if faltam else 'Todos os slides têm notas.'
    return 'Têm notas do apresentador %s.' % _numeros([s['n'] for s in com])


def _gabaritos(slides):
    itens = []
    for n, d in _atividades(slides):
        m, opcoes, certo = d.get('modalidade'), d.get('opcoes') or [], d.get('indiceCorreto')
        if m == 'quiz':
            certa = opcoes[certo] if type(certo) is int and 0 <= certo < len(opcoes) else 'sem resposta marcada'
            itens.append('Slide %d, quiz "%s": %s.' % (n, d.get('pergunta', ''), str(certa).rstrip('.')))
        elif m == 'sequencia-grafo':
            itens.append('Slide %d, sequência no grafo: %s.' % (n, ', '.join(d.get('gabarito') or []) or 'sem gabarito'))
    if not itens:
        return 'A apresentação não tem atividade com resposta certa.'
    return _linhas('Gabaritos das atividades:', itens)


def _interacoes(slides, f):
    achadas = _atividades(slides)
    com = sorted({n for n, _ in achadas})
    if re.search(r'\bsem (atividade|interac|quiz)|nao tem (atividade|quiz)', f):
        return 'Estão sem atividade %s.' % _numeros([s['n'] for s in slides if s['n'] not in com])
    if not achadas:
        return 'A apresentação não tem nenhuma atividade para os alunos.'
    marcos = [0] + com + [len(slides) + 1]
    inicio, fim = max(zip(marcos, marcos[1:]), key=lambda par: par[1] - par[0])
    texto = _linhas('Há %d atividade(s) em %d slides:' % (len(achadas), len(slides)),
                    ['Slide %d: %s. %s' % (n, _MODALIDADES.get(d.get('modalidade'), 'atividade'), d.get('pergunta', ''))
                     for n, d in achadas])
    if fim - inicio - 1 > 1:
        texto += '\nO maior trecho sem atividade vai do slide %d ao %d.' % (inicio + 1, fim - 1)
    return texto


def _vazios(slides):
    itens = []
    for s in slides:
        if not s['blocos']:
            itens.append('Slide %d não tem nenhum bloco.' % s['n'])
            continue
        for b in s['blocos']:
            d = b['d']
            if b['T'] in ('texto', 'caixa', 'citacao') and not str(d.get('texto') or '').strip():
                itens.append('Slide %d tem um bloco sem texto.' % s['n'])
            elif b['T'] == 'lista' and not any(str(i).strip() for i in d.get('itens') or []):
                itens.append('Slide %d tem uma lista sem itens.' % s['n'])
            elif b['T'] == 'atividade' and not str(d.get('pergunta') or '').strip():
                itens.append('Slide %d tem uma atividade sem pergunta.' % s['n'])
    return _linhas('Encontrei o que está incompleto:', itens) if itens else 'Não há slide nem bloco vazio.'


def _duracao(slides):
    palavras = len(re.findall(r'\w+', ' '.join(
        str(v) for s in slides if not s['d'].get('hidden') for b in s['blocos'] for v in _textos(b['d']))))
    visiveis = sum(1 for s in slides if not s['d'].get('hidden'))
    atividades = len(_atividades([s for s in slides if not s['d'].get('hidden')]))
    minutos = round(palavras / 130 + visiveis * 0.5 + atividades * 2)
    return ('Estimativa: cerca de %d minutos. A conta usa %d palavras lidas a 130 por minuto, meio minuto de '
            'explicação em cada um dos %d slides e 2 minutos em cada uma das %d atividades. O seu ritmo pode ser '
            'bem diferente.' % (minutos, palavras, visiveis, atividades))


def _textos(d):
    for campo in ('titulo', 'subtitulo', 'texto', 'pergunta', 'legenda', 'itens', 'opcoes', 'linhas', 'cabecalhos'):
        pilha = [d.get(campo)]
        while pilha:
            v = pilha.pop()
            if isinstance(v, str):
                yield v
            elif isinstance(v, list):
                pilha.extend(v)


def _contagem(slides, f):
    for padrao, tipo, nome in _TIPOS:
        if re.search(r'\b' + padrao, f):
            onde = [s['n'] for s in slides for b in s['blocos'] if b['T'] == tipo]
            if not onde:
                return 'A apresentação não tem nenhum bloco do tipo %s.' % nome
            return 'Há %d bloco(s) do tipo %s, e estão n%s.' % (len(onde), nome, _numeros(sorted(set(onde))))
    if re.search(r'\bquantos slides\b', f):
        return 'A apresentação tem %d slides.' % len(slides)
    if re.search(r'\b(tipos? de blocos?|quantos blocos)\b', f):
        total = {}
        for s in slides:
            for b in s['blocos']:
                total[b['T']] = total.get(b['T'], 0) + 1
        return _linhas('Blocos usados na apresentação:',
                       ['%s: %d' % (t, n) for t, n in sorted(total.items(), key=lambda p: -p[1])])
    return None


def _estrutura(slides):
    trechos = []
    for s in slides:
        nome = str(s['d'].get('secao') or s['d'].get('categoria') or 'sem categoria')
        if trechos and trechos[-1][0] == nome:
            trechos[-1][2] = s['n']
        else:
            trechos.append([nome, s['n'], s['n']])
    linhas = ['%s: slide %d' % (n, a) if a == b else '%s: slides %d a %d' % (n, a, b) for n, a, b in trechos]
    return '\n'.join(['Roteiro pelas categorias dos slides:'] + ['- ' + linha for linha in linhas[:60]])


def _configuracao(cabecalho, f):
    cfg, meta = cabecalho.get('cfg') or {}, cabecalho.get('m') or {}
    if re.search(r'\bautor\b', f):
        return 'O autor é %s.' % meta['autor'] if meta.get('autor') else 'A apresentação não informa o autor.'
    if re.search(r'\btransic', f):
        return 'A transição da apresentação é %s.' % (cfg.get('transicao') or 'a padrão')
    tema = {'dark': 'escuro', 'light': 'claro'}.get(cfg.get('tema'), cfg.get('tema') or 'o padrão')
    return 'O tema é %s, e a cor de destaque é %s.' % (tema, cfg.get('acento') or 'a padrão')


def responder(projeto, frase, termometro=()):
    """A resposta pronta, ou None quando a pergunta é para o modelo."""
    f = _simples(frase).strip()
    if not re.search(_PERGUNTA, f) or re.search(_DO_MODELO, f) or not hasattr(projeto, 'dados_para_consulta'):
        return None
    dados = projeto.dados_para_consulta()
    slides = dados['slides']
    if not slides:
        return None
    citado = re.search(r'\bslide (\d+)', f)
    citado = int(citado.group(1)) if citado else None
    if citado and not 1 <= citado <= len(slides):
        return 'A apresentação tem %d slides; não existe o slide %d.' % (len(slides), citado)
    if re.search(r'\b(notas?|anotac\w*)\b', f):
        return _notas(slides, f, citado, projeto.numero_atual())
    if citado:  # o resto é sobre a apresentação inteira
        return None
    if re.search(r'\b(gabarito|respostas? (certas?|corretas?))\b', f):
        return _gabaritos(slides)
    if re.search(r'\b(atividades?|interac\w*|quiz\w*)\b', f):
        return _interacoes(slides, f)
    if re.search(r'\b(vazi[oa]s?|incomplet\w*|em branco|sem texto)\b', f):
        return _vazios(slides)
    if re.search(r'\b(ocult\w*|escondid\w*|marcad\w*)\b', f):
        chave, nome = ('marked', 'marcados') if 'marcad' in f else ('hidden', 'ocultos')
        onde = [s['n'] for s in slides if s['d'].get(chave)]
        return 'Estão %s %s.' % (nome, _numeros(onde)) if onde else 'Não há slides %s.' % nome
    if re.search(r'\b(quanto tempo|duracao|quantos minutos|dura)\b', f):
        return _duracao(slides)
    if re.search(r'\b(categorias?|estrutura|roteiro|indice|sumario|secoes|assuntos|topicos da aula)\b', f):
        return _estrutura(slides)
    if re.search(r'\b(tema|transic\w*|autor|cor de destaque)\b', f) and re.search(r'\b(apresentacao|aula|autor|tema)\b', f):
        return _configuracao(dados['cabecalho'], f)
    return _contagem(slides, f)
