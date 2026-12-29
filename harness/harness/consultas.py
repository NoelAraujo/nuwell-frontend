"""Perguntas sobre a apresentação e o catálogo do Nuwell que o próprio código responde, sem modelo.

Contar, listar, buscar e localizar é trabalho de código: o modelo pequeno erra ou inventa. Quando
a pergunta não é de um destes assuntos, `responder` devolve None e a conversa segue para o modelo.
"""
import re

from . import verificador
from .tarefas import _simples

_PERGUNTA = (r'^(quant|quais|qual|tem\b|ha\b|existe|onde|aonde|em\s+qu(al|e)|list[ae]|mostr[ae]|'
             r'procur[ae]|busqu?e|compar[ae]|posso|esta\s+pront|algum[ao]?\b|me\s+(diga|mostre|liste)|'
             r'(eu\s+)?quero\s+(saber|ver)|faca\s+um\s+checklist|o\s+que\s+tem)|\?$')
_URL_RE = re.compile(r'https?://[^\s"\'<>)\]]+', re.I)
# Pedidos de opinião ou de redação são do modelo, mesmo que citem "atividade" ou "nota".
_DO_MODELO = r'\b(resum|expli|sugir|sugest|melhor|reescrev|simplific|encurt|como (posso|faco|melhorar)|por que)'
_TIPOS = [(r'tabelas?', 'tabela', 'tabela'), (r'grafos?\b', 'grafos', 'grafo'), (r'listas?\b', 'lista', 'lista'),
          (r'caixas?\b', 'caixa', 'caixa de destaque'), (r'(formulas?|equac\w*)', 'equacao', 'fórmula'),
          (r'codigos?\b', 'codigo', 'código'), (r'(figuras?|imagens|imagem)\b', 'figura', 'figura'),
          (r'videos?\b', 'video', 'vídeo'), (r'linhas? do tempo', 'timeline', 'linha do tempo'),
          (r'citac\w*', 'citacao', 'citação'), (r'paragrafos?\b', 'texto', 'parágrafo'),
          (r'cenas?\s*3d', 'cena3d', 'cena 3D'), (r'simulac\w*\s+de\s+movimento', 'movimento', 'simulação de movimento')]
_MODALIDADES = {'quiz': 'quiz', 'votacao': 'votação', 'resposta-aberta': 'resposta aberta',
                'sequencia-grafo': 'sequência no grafo'}
_MAXIMO = 15
_STOP_BUSCA = {
    'slide', 'slides', 'aula', 'apresentacao', 'arquivo', 'ndjson', 'pasta', 'caminho',
    'atividade', 'atividades', 'quiz', 'nota', 'notas', 'gabarito', 'gabaritos', 'tema',
    'bloco', 'blocos', 'erro', 'erros', 'problema', 'problemas', 'video', 'videos',
    'figura', 'figuras', 'imagem', 'imagens', 'tabela', 'tabelas', 'grafo', 'grafos',
    'lista', 'listas', 'formula', 'formulas', 'equacao', 'equacoes', 'codigo', 'codigos',
}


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


def _textos(d):
    for campo in ('titulo', 'subtitulo', 'texto', 'pergunta', 'legenda', 'latex', 'codigo',
                  'itens', 'opcoes', 'linhas', 'cabecalhos'):
        pilha = [d.get(campo)]
        while pilha:
            v = pilha.pop()
            if isinstance(v, str):
                yield v
            elif isinstance(v, list):
                pilha.extend(v)


def _palavras_slide(slide):
    texto = ' '.join(v for b in slide['blocos'] for v in _textos(b['d']))
    return len(re.findall(r'\w+', texto))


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
        faltam = [s['n'] for s in slides if s['n'] not in com]
        return 'Estão sem atividade %s.' % _numeros(faltam) if faltam else 'Todos os slides têm atividade.'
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
    mostrados = [s for s in slides if not s['d'].get('hidden')]
    palavras = sum(_palavras_slide(s) for s in mostrados)
    visiveis, atividades = len(mostrados), len(_atividades(mostrados))
    minutos = round(palavras / 130 + visiveis * 0.5 + atividades * 2)
    return ('Estimativa: cerca de %d minutos. A conta usa %d palavras lidas a 130 por minuto, meio minuto de '
            'explicação em cada um dos %d slides e 2 minutos em cada uma das %d atividades. O seu ritmo pode ser '
            'bem diferente.' % (minutos, palavras, visiveis, atividades))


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
    if re.search(r'\b(resolucao|tamanho do slide|dimensoes|proporcao|largura|altura)\b', f):
        sw, sh = cfg.get('sw'), cfg.get('sh')
        if sw and sh:
            return 'A resolução configurada dos slides é %s × %s px.' % (sw, sh)
        return 'A apresentação usa a resolução padrão do editor.'
    tema = {'dark': 'escuro', 'light': 'claro', 'system': 'do sistema'}.get(cfg.get('tema'), cfg.get('tema') or 'o padrão')
    return 'O tema é %s, e a cor de destaque é %s.' % (tema, cfg.get('acento') or 'a padrão')


def _conteudo_slide(slide):
    cat = slide['d'].get('categoria') or 'sem categoria'
    blocos = slide['blocos']
    if not blocos:
        return 'Slide %d (%s): está vazio (nenhum bloco).' % (slide['n'], cat)
    itens = []
    for b in blocos:
        d = b['d']
        resumo = (
            d.get('titulo') or d.get('texto') or d.get('pergunta') or d.get('latex')
            or d.get('cena') or (', '.join(str(i) for i in (d.get('itens') or [])[:3]))
            or d.get('url') or d.get('imagem') or ''
        )
        resumo = re.sub(r'\s+', ' ', str(resumo)).strip()
        if len(resumo) > 90:
            resumo = resumo[:87] + '…'
        itens.append('%s (%s)%s' % (b['T'], b['i'], ': ' + resumo if resumo else ''))
    nota = str(slide['d'].get('notes') or '').strip()
    saida = _linhas('Slide %d (%s) — %d bloco(s), %d palavra(s):' % (
        slide['n'], cat, len(blocos), _palavras_slide(slide)), itens)
    if nota:
        saida += '\nNotas: %s' % (nota[:120] + ('…' if len(nota) > 120 else ''))
    return saida


def _titulo_slide(slide):
    for b in slide['blocos']:
        t = str((b['d'] or {}).get('titulo') or '').strip()
        if t:
            return 'O título do slide %d é "%s".' % (slide['n'], t)
    cat = str(slide['d'].get('categoria') or '').strip()
    if cat:
        return 'O slide %d não tem bloco de título; a categoria dele é "%s".' % (slide['n'], cat)
    return 'O slide %d não tem título nem categoria definida.' % slide['n']


def _formulas(slides):
    itens = []
    for s in slides:
        for b in s['blocos']:
            if b['T'] == 'equacao':
                latex = re.sub(r'\s+', ' ', str(b['d'].get('latex') or '').strip())
                leg = str(b['d'].get('legenda') or '').strip()
                extra = (' (%s)' % leg) if leg else ''
                itens.append('Slide %d (%s): %s%s' % (s['n'], b['i'], latex[:100] or '(vazia)', extra))
    if not itens:
        return 'A apresentação não tem nenhum bloco de equação/fórmula.'
    return _linhas('Equações/fórmulas na apresentação (%d):' % len(itens), itens)


def _links(slides):
    itens = []
    vistos = set()
    for s in slides:
        textos = [str(s['d'].get('notes') or '')]
        for b in s['blocos']:
            d = b['d']
            for campo in ('url', 'imagem'):
                val = str(d.get(campo) or '').strip()
                if val.startswith(('http://', 'https://')):
                    textos.append(val)
            textos.extend(_textos(d))
        for url in _URL_RE.findall(' '.join(textos)):
            limpa = url.rstrip('.,;:')
            chave = (s['n'], limpa)
            if chave not in vistos:
                vistos.add(chave)
                itens.append('Slide %d: %s' % (s['n'], limpa))
    if not itens:
        return 'A apresentação não contém links nem URLs externas.'
    return _linhas('Links e URLs encontrados na apresentação (%d):' % len(itens), itens)


def _citacoes_e_fontes(slides):
    itens = []
    for s in slides:
        for b in s['blocos']:
            t, d = b['T'], b['d']
            if t == 'citacao':
                fonte = str(d.get('fonte') or 'sem fonte').strip()
                trecho = re.sub(r'\s+', ' ', str(d.get('texto') or '').strip())[:70]
                itens.append('Slide %d (%s): "%s" — %s' % (s['n'], b['i'], trecho, fonte))
            elif t == 'artigo':
                titulo = str(d.get('titulo') or 'Artigo sem título').strip()
                itens.append('Slide %d (%s): artigo "%s"' % (s['n'], b['i'], titulo))
    if not itens:
        return 'A apresentação não tem blocos de citação nem artigos referenciados.'
    return _linhas('Citações e fontes na apresentação (%d):' % len(itens), itens)


def _codigos(slides):
    itens = []
    for s in slides:
        for b in s['blocos']:
            if b['T'] == 'codigo':
                d = b['d']
                ling = str(d.get('linguagem') or 'sem linguagem').strip()
                codigo = str(d.get('codigo') or '')
                linhas_cod = len([ln for ln in codigo.splitlines() if ln.strip()])
                estado = '%d linha(s)' % linhas_cod if linhas_cod else 'vazio'
                itens.append('Slide %d (%s): %s (%s)' % (s['n'], b['i'], ling, estado))
    if not itens:
        return 'A apresentação não tem nenhum bloco de código.'
    return _linhas('Blocos de código na apresentação (%d):' % len(itens), itens)


def _figuras_sem_legenda(slides):
    sem = []
    total_fig = 0
    for s in slides:
        for b in s['blocos']:
            if b['T'] == 'figura':
                total_fig += 1
                if not str(b['d'].get('legenda') or '').strip():
                    sem.append('Slide %d (%s)' % (s['n'], b['i']))
    if not total_fig:
        return 'A apresentação não tem nenhum bloco de figura.'
    if not sem:
        return 'Todas as %d figura(s) da apresentação têm legenda.' % total_fig
    return _linhas('Figuras sem legenda (%d de %d):' % (len(sem), total_fig), sem)


def _listas_longas(slides):
    listas = []
    for s in slides:
        for b in s['blocos']:
            if b['T'] == 'lista':
                n_itens = len([i for i in (b['d'].get('itens') or []) if str(i).strip()])
                titulo = str(b['d'].get('titulo') or 'sem título').strip()
                listas.append((n_itens, s['n'], b['i'], titulo))
    if not listas:
        return 'A apresentação não tem nenhuma lista.'
    longas = [x for x in sorted(listas, reverse=True) if x[0] > 7]
    if longas:
        return _linhas('Listas longas (acima de 7 itens — podem ficar densas na projeção):', [
            'Slide %d (%s, "%s"): %d itens' % (n, bid, tit, qtd) for qtd, n, bid, tit in longas
        ])
    maior = max(listas)
    return 'Nenhuma lista passa de 7 itens. A maior está no slide %d ("%s"), com %d itens.' % (
        maior[1], maior[3], maior[0])


def _faixa_slides(slides, inicio, fim):
    a, b = min(inicio, fim), max(inicio, fim)
    selecionados = [s for s in slides if a <= s['n'] <= b]
    if not selecionados:
        return 'A apresentação tem %d slides; não encontrei slides na faixa %d a %d.' % (len(slides), a, b)
    partes = []
    for s in selecionados[:10]:
        partes.append(_conteudo_slide(s))
    if len(selecionados) > 10:
        partes.append('… (+%d slide(s) omitido(s)).' % (len(selecionados) - 10))
    return '\n\n'.join(partes)


def _comparar_slides(slides, n1, n2):
    if not (1 <= n1 <= len(slides)) or not (1 <= n2 <= len(slides)):
        return 'A apresentação tem %d slides; escolha números válidos para comparar.' % len(slides)
    s1, s2 = slides[n1 - 1], slides[n2 - 1]
    return 'Comparação entre slide %d e slide %d:\n\n%s\n\n%s' % (
        n1, n2, _conteudo_slide(s1), _conteudo_slide(s2))


def _midias_e_arquivos(slides, so_pendentes=False):
    usados, pendentes = [], []
    for s in slides:
        for b in s['blocos']:
            t, d = b['T'], b['d']
            if t == 'figura':
                if d.get('mermaid'):
                    usados.append('Slide %d: figura Mermaid (%s)' % (s['n'], b['i']))
                elif d.get('tikz'):
                    usados.append('Slide %d: figura TikZ (%s)' % (s['n'], b['i']))
                elif str(d.get('imagem') or '').strip():
                    usados.append('Slide %d: imagem "%s" (%s)' % (s['n'], d['imagem'], b['i']))
                else:
                    pendentes.append('Slide %d: figura %s sem arquivo de imagem preenchido' % (s['n'], b['i']))
            elif t == 'video':
                if str(d.get('url') or '').strip():
                    usados.append('Slide %d: vídeo "%s" (%s)' % (s['n'], d['url'], b['i']))
                else:
                    pendentes.append('Slide %d: vídeo %s sem URL/arquivo preenchido' % (s['n'], b['i']))
            elif t == 'objeto3d':
                arq = str(((d.get('modelo') or {}).get('arquivo')) or '').strip()
                if arq:
                    usados.append('Slide %d: objeto 3D "%s" (%s)' % (s['n'], arq, b['i']))
                else:
                    pendentes.append('Slide %d: objeto 3D %s sem arquivo .glb preenchido' % (s['n'], b['i']))
    if so_pendentes:
        if not pendentes:
            return 'Não há imagens, vídeos ou objetos 3D pendentes para preencher.'
        return _linhas('Mídias pendentes para escolher no editor (%d):' % len(pendentes), pendentes)
    if not usados and not pendentes:
        return 'A apresentação não usa imagens, vídeos nem arquivos externos.'
    linhas = []
    if usados:
        linhas.append(_linhas('Mídias e figuras na apresentação (%d):' % len(usados), usados))
    if pendentes:
        linhas.append(_linhas('Pendentes para preencher no editor (%d):' % len(pendentes), pendentes))
    return '\n'.join(linhas)


def _mais_carregado(slides):
    ranking = sorted(
        [(s['n'], _palavras_slide(s), len(s['blocos']), s['d'].get('categoria') or 'sem categoria') for s in slides],
        key=lambda x: (-x[1], -x[2], x[0]),
    )
    itens = ['Slide %d (%s): %d palavra(s), %d bloco(s)' % (n, cat, pal, bl) for n, pal, bl, cat in ranking[:5]]
    return _linhas('Slides com mais conteúdo (ordenados por palavras):', itens)


def _extrair_termo_busca(frase, f):
    aspas = re.findall(r'["“\'‘]([^"”\'’]{2,80})["”\'’]', frase)
    if aspas:
        return aspas[0].strip()
    padroes = (
        r'\b(?:falo|fala|falamos|menciona|cita|aparece|trata|aborda|tem|contem|esta)\s+'
        r'(?:sobre\s+|de\s+|do\s+|da\s+|a\s+palavra\s+|o\s+termo\s+)?([a-z0-9][a-z0-9\s-]{1,40})$',
        r'^(?:procure|busque|encontre|localize)\s+(?:por\s+|a\s+palavra\s+|o\s+termo\s+)?'
        r'([a-z0-9][a-z0-9\s-]{1,40}?)(?:\s+na\s+aula|\s+nos\s+slides|\s+na\s+apresentacao)?$',
    )
    limpa = re.sub(r'[?!.\s]+$', '', f)
    limpa = re.sub(r'\s+(?:na\s+aula|nos\s+slides|na\s+apresentacao)$', '', limpa)
    for padrao in padroes:
        m = re.search(padrao, limpa)
        if m:
            termo = m.group(1).strip()
            if len(termo) >= 2 and termo not in _STOP_BUSCA:
                return termo
    return None


def _buscar_termo(slides, termo):
    alvo = _simples(termo)
    achados = []
    for s in slides:
        partes = [str(s['d'].get('categoria') or ''), str(s['d'].get('notes') or '')]
        for b in s['blocos']:
            partes.extend(_textos(b['d']))
        trecho = next((p.strip() for p in partes if alvo in _simples(p)), None)
        if trecho is not None:
            curto = re.sub(r'\s+', ' ', trecho)[:90]
            achados.append('Slide %d: "%s"' % (s['n'], curto))
    if not achados:
        return 'Não encontrei "%s" em nenhum dos %d slides.' % (termo, len(slides))
    return _linhas('Encontrei "%s" em %d slide(s):' % (termo, len(achados)), achados)


def _prontidao(projeto, slides):
    diag = verificador.verificar(projeto)
    pendentes = []
    for s in slides:
        for b in s['blocos']:
            t, d = b['T'], b['d']
            if t == 'figura' and not (d.get('mermaid') or d.get('tikz') or str(d.get('imagem') or '').strip()):
                pendentes.append('Slide %d (figura %s)' % (s['n'], b['i']))
            elif t == 'video' and not str(d.get('url') or '').strip():
                pendentes.append('Slide %d (vídeo %s)' % (s['n'], b['i']))
            elif t == 'objeto3d' and not str(((d.get('modelo') or {}).get('arquivo')) or '').strip():
                pendentes.append('Slide %d (objeto 3D %s)' % (s['n'], b['i']))
    com_notas = sum(1 for s in slides if str(s['d'].get('notes') or '').strip())
    atividades = len(_atividades(slides))
    pronta = diag['ok'] and not pendentes
    cabeca = ('Checklist de prontidão: a aula está pronta para apresentar (%d slide(s)).' % len(slides)
              if pronta else
              'Checklist de prontidão: há pendências antes de apresentar (%d slide(s)).' % len(slides))
    itens = [
        'Verificação estrutural: %s' % diag['resumo'],
        'Mídias externas pendentes: %s' % (', '.join(pendentes) if pendentes else 'nenhuma'),
        'Notas do apresentador: %d de %d slides' % (com_notas, len(slides)),
        'Atividades interativas: %d' % atividades,
    ]
    if diag['erros']:
        itens.append('Primeiro erro: %s' % diag['erros'][0]['mensagem'])
    return _linhas(cabeca, itens)


def _catalogo(f):
    """Responde perguntas sobre recursos suportados pelo Nuwell direto do esquema real."""
    pede_catalogo = bool(re.search(
        r'\b(existem|existe|disponive\w*|suportad\w*|posso\s+usar|consegue\s+criar|'
        r'catalogo|opcoes\s+de|tipos?\s+de\s+bloco\w*\s+(?:existem|no\s+nuwell|posso|disponive))', f
    )) or bool(re.search(r'\bno\s+nuwell\b', f))
    if not pede_catalogo:
        return None
    from . import blocos as mod_blocos

    # Tipos de bloco disponíveis no Nuwell
    if re.search(r'\b(tipos?\s+de\s+blocos?|quais\s+blocos(?!\s+de\s+))\b', f):
        itens = ['%s: %s' % (k, v) for k, v in mod_blocos.RESUMOS.items()]
        return '\n'.join(['Tipos de bloco disponíveis no Nuwell (%d):' % len(itens)] + ['- ' + i for i in itens])

    # Cenas 3D (geral ou filtrada por disciplina)
    if re.search(r'\b(cenas?\s*3d|simulac\w*\s*3d|simulac\w*)\b', f) and not re.search(r'\bmovimento\b', f):
        dados_cena = mod_blocos.RAMOS['cena3d']['properties']['d']
        disciplinas = dados_cena.get('x-nuwell-disciplinas') or []
        cenas = dados_cena.get('x-nuwell-cenas') or []
        disc_match = next(
            (d for d in disciplinas if _simples(d['id']) in f or _simples(d['nome'].split()[0]) in f),
            None,
        )
        if disc_match:
            filtradas = [c for c in cenas if c.get('disciplina') == disc_match['id']]
            return _linhas(
                'Cenas 3D de %s (%d):' % (disc_match['nome'], len(filtradas)),
                ['%s (%s): %s' % (c['nome'], c['id'], c.get('dica', '')) for c in filtradas],
            )
        por_disc = {}
        for c in cenas:
            por_disc[c.get('disciplina', '')] = por_disc.get(c.get('disciplina', ''), 0) + 1
        itens = ['%s (%s): %d cena(s)' % (d['nome'], d['id'], por_disc.get(d['id'], 0)) for d in disciplinas]
        return (_linhas('Disciplinas com cenas 3D prontas no Nuwell (%d cenas no total):' % len(cenas), itens)
                + '\nPergunte por uma disciplina (ex.: "quais cenas 3D de óptica existem?") para listar os nomes.')

    # Simulações de movimento (cinemática)
    if re.search(r'\bmovimento\b|\bcinematica\b', f):
        cenas_mov = mod_blocos.RAMOS['movimento']['properties']['d']['properties']['cena']['enum']
        return 'Simulações de movimento disponíveis no Nuwell: %s.' % ', '.join(cenas_mov)

    # Temas disponíveis
    if re.search(r'\btemas\b', f):
        temas = mod_blocos.RAMOS[None]['properties']['cfg']['properties']['tema']['enum']
        nomes = {'light': 'light (claro)', 'dark': 'dark (escuro)', 'system': 'system (sistema)'}
        return 'Temas disponíveis no Nuwell: %s.' % ', '.join(nomes.get(t, t) for t in temas)

    # Transições disponíveis
    if re.search(r'\btransicoes\b', f):
        trans = mod_blocos.RAMOS[None]['properties']['cfg']['properties']['transicao']['enum']
        return 'Transições de slide disponíveis no Nuwell: %s.' % ', '.join(trans)

    return None


def responder(projeto, frase, termometro=()):
    """A resposta pronta, ou None quando a pergunta é para o modelo."""
    f = _simples(frase).strip()
    if not re.search(_PERGUNTA, f) or re.search(_DO_MODELO, f):
        return None
    if re.match(r'^(?:pode\s+)?(?:cri[ae]r?|mont[ae]r?|adicion\w*|inclu\w*|mud[ae]r?|alter[ae]r?|troqu\w*|remov\w*|apag\w*|corrij\w*|traduz\w*)\b', f):
        return None

    # Catálogo real do Nuwell funciona mesmo com apresentação vazia
    resp_cat = _catalogo(f)
    if resp_cat:
        return resp_cat

    if not hasattr(projeto, 'dados_para_consulta'):
        return None
    dados = projeto.dados_para_consulta()
    slides = dados['slides']
    if not slides:
        if re.search(r'\bquantos slides\b', f):
            return 'A apresentação ainda não tem nenhum slide.'
        return None

    # Comparação de dois slides ("compare o slide 2 com o slide 5") ou faixa ("mostre os slides 2 a 5")
    m_comp = re.search(r'\bcompar[ae]\w*\s+(?:o\s+)?slide\s+(\d+)\s+(?:com|e)\s+(?:o\s+)?slide\s+(\d+)\b', f)
    if m_comp:
        return _comparar_slides(slides, int(m_comp.group(1)), int(m_comp.group(2)))
    m_faixa = re.search(r'\bslides\s+(\d+)\s*(?:a|ate|-)\s*(\d+)\b', f)
    if m_faixa and re.search(r'\b(mostr[ae]|ver|list[ae]|exib[ae]|conteudo|o\s+que\s+tem)\b', f):
        return _faixa_slides(slides, int(m_faixa.group(1)), int(m_faixa.group(2)))

    citado = re.search(r'\bslide (\d+)', f)
    citado = int(citado.group(1)) if citado else None
    if citado and not 1 <= citado <= len(slides):
        return 'A apresentação tem %d slides; não existe o slide %d.' % (len(slides), citado)

    atual = projeto.numero_atual() if hasattr(projeto, 'numero_atual') else 1
    if re.search(r'\b(notas?|anotac\w*)\b', f):
        return _notas(slides, f, citado, atual)

    # Perguntas sobre um slide específico (ou o slide atual)
    if citado or re.search(r'\b(deste|neste|desse|nesse|atual)\s+slide\b|\bslide\s+atual\b', f):
        alvo = slides[(citado or atual) - 1]
        if re.search(r'\b(em\s+qual\s+slide\s+estou|qual\s+(e\s+)?o\s+slide\s+atual)\b', f):
            return 'Você está no slide %d de %d (%s).' % (alvo['n'], len(slides), alvo['d'].get('categoria') or 'sem categoria')
        if re.search(r'\b(o\s+que\s+tem|conteudo|blocos)\b', f):
            return _conteudo_slide(alvo)
        if re.search(r'\btitulo\b', f):
            return _titulo_slide(alvo)
        if re.search(r'\bquantas\s+palavras\b', f):
            return 'O slide %d tem %d palavra(s).' % (alvo['n'], _palavras_slide(alvo))
        if citado:
            return None

    if re.search(r'\b(em\s+qual\s+slide\s+estou|qual\s+(e\s+)?o\s+slide\s+atual)\b', f):
        alvo = slides[atual - 1]
        return 'Você está no slide %d de %d (%s).' % (alvo['n'], len(slides), alvo['d'].get('categoria') or 'sem categoria')

    if re.search(r'\b(pront[ao]\s+para\s+apresentar|posso\s+apresentar|checklist)\b', f):
        return _prontidao(projeto, slides)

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
    if re.search(r'\bquantas\s+palavras\b', f):
        total_pal = sum(_palavras_slide(s) for s in slides)
        return 'A apresentação tem %d palavra(s) em %d slide(s) (média de %d por slide).' % (
            total_pal, len(slides), round(total_pal / len(slides)))
    if re.search(r'\bmais\s+(carregad\w*|pesad\w*|texto|palavras|longo|blocos)\b', f):
        return _mais_carregado(slides)
    if re.search(r'\b(titulo|nome)\s+da\s+(aula|apresentacao)\b', f):
        return 'O título da apresentação é "%s".' % (dados['cabecalho'].get('t') or 'Aula nova')
    if re.search(r'\b(quais|list[ae]|mostr[ae])\b', f) and re.search(r'\b(formulas?|equac\w*)\b', f):
        return _formulas(slides)
    if re.search(r'\b(links?|urls?|enderecos?\s+web)\b', f):
        return _links(slides)
    if re.search(r'\b(citac\w*|fontes?\s+bibliograf\w*|quais\s+fontes|referencias)\b', f) and not re.search(r'\bquant', f):
        return _citacoes_e_fontes(slides)
    if re.search(r'\b(quais|list[ae]|mostr[ae])\b', f) and re.search(r'\bcodigos?\b', f):
        return _codigos(slides)
    if re.search(r'\b(figuras?|imagens?)\b.*\bsem\s+legenda\b|\bsem\s+legenda\b', f):
        return _figuras_sem_legenda(slides)
    if re.search(r'\blistas?\b.*\b(longa|longas|grande|grandes|muitos\s+itens)\b|\b(longa|grande)\s+demais\b.*\blista\b', f):
        return _listas_longas(slides)
    if re.search(r'\b(falta\w*.*\b(preencher|imagens?|videos?|midias?|arquivos?|objetos?\s*3d)|pendentes?|sem\s+(imagem|video|arquivo)|arquivos?\s+externos?|midias?)\b', f):
        so_pend = bool(re.search(r'\b(falta|pendente|sem\s+)', f))
        return _midias_e_arquivos(slides, so_pendentes=so_pend)
    if re.search(r'\b(categorias?|estrutura|roteiro|indice|sumario|secoes|assuntos|topicos da aula)\b', f):
        return _estrutura(slides)
    if re.search(r'\b(tema|transic\w*|autor|cor de destaque|resolucao|proporcao|dimensoes)\b', f) and re.search(r'\b(apresentacao|aula|autor|tema|slides?|transic\w*)\b', f):
        return _configuracao(dados['cabecalho'], f)

    # Busca textual exata por termo ("em qual slide falo de Fourier?", "onde aparece entropia?")
    if re.search(r'^(em\s+qu(al|e)\s+slides?|qu(al|ais)\s+slides?|onde|procure|busque|encontre|localize)\b', f):
        termo = _extrair_termo_busca(frase, f)
        if termo:
            return _buscar_termo(slides, termo)

    return _contagem(slides, f)
