"""Cores em um trecho de texto: seleção no conteúdo em qualquer bloco.

Nos campos de texto normais a cor vira ``\\textcolor``/``\\colorbox`` no próprio
texto, a mesma marcação que o editor grava. Em títulos (que usam runs ricos em
NDJSON) a cor é gravada nos atributos do run, preservando o restante da formatação.
"""
import copy
import re
import unicodedata

from .. import estilos

PALAVRAS = (r'\b(?:selecion\w*|pint\w*|colorir|color\w*|textcolor|colorbox|palavra(?:s)?|trecho|partes?|'
            r'cor(?:es)?|vermelh\w*|azul|verde|amarel\w*|laranj\w*|rox\w*|ros\w*|pret\w*|branc\w*|cinza|'
            r'turquesa|ambar|realc\w*|marcar?|destaque|destacar)\b')
TIPOS = ()
_S = {'type': 'string'}

FERRAMENTAS = [
    estilos.funcao('formatar_trecho',
                   'Colore apenas um trecho de texto de um bloco, sem reescrever o resto. Informe o bloco e o '
                   'trecho exato; campo aponta o texto (ex.: texto, titulo, itens.0). cor é a letra; marcador é '
                   'o realce. Aceita nome, #rrggbb ou destaque. Funciona em qualquer bloco de texto; títulos '
                   'guardam a cor nos runs. Para vários slides, use formatar_trecho_em_slides.',
                   {'bloco': _S, 'trecho': _S, 'cor': _S, 'marcador': _S, 'campo': _S}, ['bloco', 'trecho']),
    estilos.funcao('formatar_trecho_em_slides',
                   'Colore ou realça todas as ocorrências de um trecho nos campos de texto dos slides indicados, '
                   'sem mudar o resto do bloco. Use para "deixe a palavra X em destaque em cada slide". slides '
                   'aceita "todas" (padrão), "2-5" ou "2,4"; títulos guardam a cor nos runs.',
                   {'trecho': _S, 'cor': _S, 'marcador': _S, 'slides': _S}, ['trecho']),
]

_ESTRUTURAIS = {'mermaid', 'tikz', 'tikzMotor', 'formas', 'ligacoes', 'vertices', 'arestas', 'modelo'}
_NAO_TEXTO = {
    'codigo', 'linguagem', 'tikz', 'tikzMotor', 'mermaid', 'imagem', 'imagens', 'url', 'href', 'arquivo', 'arquivos', 'src',
    'poster', 'video', 'alt', 'referencias', 'cor', 'cores', 'corTexto', 'corSecundaria', 'corFundo', 'borda',
    'background', 'paleta', 'palette', 'estilo', 'visual', 'tipo', 'modalidade', 'layout', 'alinhamento',
    'alinhamentoVertical', 'icone', 'forma', 'cena', 'aparelho', 'orientacao', 'sangria', 'posicao', 'grafico',
    'heatmap', 'deducao', 'anotacoesEquacao', 'paginas', 'notas', 'notes', 'rodape', 'credito', 'descricao',
    'tipoVisual', 'semSubtitulo', 'ordenada', 'estiloNumero', 'inicio', 'maximo', 'minimo', 'passo',
    'aparencia', 'config', 'formatacao', 'formas', 'ligacoes', 'modelo', 'vertices', 'arestas', 'motivo',
}


def _b():
    from .. import blocos
    return blocos


def _partes(campo):
    partes = [p for p in str(campo or '').replace('[', '.').replace(']', '').split('.') if p]
    if partes[:1] in (['d'], ['dados']):
        partes = partes[1:]
    return partes


def _descer(raiz, partes):
    valor = raiz
    for parte in partes:
        if isinstance(valor, list):
            try:
                valor = valor[int(parte)]
            except (ValueError, IndexError):
                raise ValueError('O campo "%s" não existe.' % '.'.join(map(str, partes))) from None
        elif isinstance(valor, dict):
            if parte not in valor:
                raise ValueError('O campo "%s" não existe neste bloco.' % '.'.join(map(str, partes)))
            valor = valor[parte]
        else:
            raise ValueError('O campo "%s" não é texto.' % '.'.join(map(str, partes)))
    return valor


def _definir(raiz, partes, novo):
    if not partes:
        raise ValueError('Informe o campo do texto.')
    pai = _descer(raiz, partes[:-1])
    if isinstance(pai, list):
        pai[int(partes[-1])] = novo
    elif isinstance(pai, dict):
        pai[partes[-1]] = novo
    else:
        raise ValueError('O campo "%s" não pode receber texto.' % '.'.join(map(str, partes)))


def _folhas(valor, caminho=(), chave=None):
    """Caminhos de strings de texto do bloco, sem entrar em propriedades técnicas."""
    if isinstance(valor, str):
        if chave not in _NAO_TEXTO:
            yield caminho, valor
    elif isinstance(valor, list):
        for indice, item in enumerate(valor):
            yield from _folhas(item, caminho + (indice,), chave)
    elif isinstance(valor, dict):
        for nome, item in valor.items():
            if nome in _NAO_TEXTO:
                continue
            yield from _folhas(item, caminho + (nome,), nome)


def _remover_comandos_de_cor(texto):
    for _ in range(6):
        novo = re.sub(r'\\(?:textcolor|colorbox)\s*\{[^{}]*\}\s*\{([^{}]*)\}', r'\1', texto)
        if novo == texto:
            break
        texto = novo
    return texto


def _detectar_envoltorio(texto, inicio, fim, comandos):
    re_comando = re.compile(r'\\(%s)\s*\{[^{}]*\}\s*\{' % '|'.join(comandos))
    melhor = None
    for achado in re_comando.finditer(texto):
        if achado.start() > inicio:
            break
        conteudo_inicio = achado.end()
        prof = 0
        conteudo_fim = -1
        i = conteudo_inicio
        while i < len(texto):
            if texto[i] == '\\' and i + 1 < len(texto):
                i += 2
                continue
            if texto[i] == '{':
                prof += 1
            elif texto[i] == '}':
                if prof == 0:
                    conteudo_fim = i
                    break
                prof -= 1
            i += 1
        if conteudo_fim < 0:
            continue
        fim_total = conteudo_fim + 1
        if (inicio >= achado.start() and fim <= fim_total
                and (inicio >= conteudo_inicio or (inicio == achado.start() and fim == fim_total))):
            melhor = (achado.start(), fim_total, conteudo_inicio, conteudo_fim, achado.group(1))
    return melhor


def _aplicar_comando(texto, inicio, fim, comando, cor):
    prefixo = '\\%s{%s}{' % (comando, cor)
    envoltorio = _detectar_envoltorio(texto, inicio, fim, (comando,))
    if envoltorio and inicio <= envoltorio[2] and fim >= envoltorio[3]:
        miolo = texto[envoltorio[2]:envoltorio[3]]
        novo_texto = texto[:envoltorio[0]] + prefixo + miolo + '}' + texto[envoltorio[1]:]
        return novo_texto, envoltorio[0] + len(prefixo), envoltorio[0] + len(prefixo) + len(miolo)
    selecionado = texto[inicio:fim]
    novo_texto = texto[:inicio] + prefixo + selecionado + '}' + texto[fim:]
    return novo_texto, inicio + len(prefixo), inicio + len(prefixo) + len(selecionado)


def _valor_inline(valor, marcador):
    b = _b()
    nome = b._simples(valor).strip()
    if nome in b._APELIDOS_DO_DESTAQUE or nome in ('accent', 'acento', 'primary',
                                                   'var(--harmonia-text-0)', 'marcador:destaque'):
        return 'marcador:destaque' if marcador else 'var(--harmonia-text-0)'
    if nome.startswith('var(--harmonia-') or nome.startswith('marcador:'):
        return str(valor).strip()
    return b._cor(valor)


def _atributos_de_cor(valor, marcador):
    b = _b()
    nome = b._simples(valor).strip()
    if nome in b._APELIDOS_DO_DESTAQUE or nome in ('accent', 'acento', 'primary',
                                                   'var(--harmonia-text-0)', 'marcador:destaque'):
        return {'highlight': True} if marcador else {'accent': True}
    if nome.startswith('var(--harmonia-') or nome.startswith('marcador:'):
        raise ValueError('Em título, use "destaque" ou #rrggbb na cor do trecho.')
    hexa = b._cor(valor)
    return {'highlight': hexa} if marcador else {'color': hexa}


def _runs_do_titulo(valor, campo):
    if isinstance(valor, str):
        return [{'t': valor}]
    if isinstance(valor, list):
        runs = []
        for item in valor:
            if isinstance(item, str):
                runs.append({'t': item})
            elif isinstance(item, dict) and isinstance(item.get('t'), str):
                run = copy.deepcopy(item)
                runs.append(run)
            else:
                raise ValueError('O campo %s tem um trecho de título inválido.' % campo)
        return runs
    raise ValueError('O campo %s não tem texto para colorir.' % campo)


def _dados_do_run(run):
    dados = copy.deepcopy(run.get('a')) if isinstance(run.get('a'), dict) else {}
    return dados


def _aplicar_no_titulo(bloco, campo, trecho, cor, marcador):
    runs = _runs_do_titulo(bloco['d'].get(campo), campo)
    if any(re.search(r'\$|\\[A-Za-z]', run['t']) for run in runs):
        raise ValueError('Título com LaTeX ou marcação: a cor por trecho usaria os runs e perderia a fórmula. '
                         'Colora o título inteiro pela aparência ou edite no estúdio do título.')
    visivel = ''.join(run['t'] for run in runs)
    if visivel.count(trecho) != 1:
        raise ValueError('O trecho "%s" aparece %d vez(es) em %s; informe um trecho único.'
                         % (trecho, visivel.count(trecho), campo))
    inicio = visivel.find(trecho)
    fim = inicio + len(trecho)
    alteracoes = {}
    if cor:
        alteracoes.update(_atributos_de_cor(cor, False))
    if marcador:
        alteracoes.update(_atributos_de_cor(marcador, True))
    novos, posicao = [], 0
    for run in runs:
        texto = run['t']
        fim_run = posicao + len(texto)
        if fim_run <= inicio or posicao >= fim:
            novos.append(run)
        else:
            corte_ini = max(0, inicio - posicao)
            corte_fim = min(len(texto), fim - posicao)
            for parte_i, parte_f in ((0, corte_ini), (corte_ini, corte_fim), (corte_fim, len(texto))):
                if parte_f <= parte_i:
                    continue
                parte = copy.deepcopy(run)
                parte['t'] = texto[parte_i:parte_f]
                if parte_i == corte_ini and parte_f == corte_fim:
                    dados = _dados_do_run(parte)
                    dados.update(alteracoes)
                    if dados:
                        parte['a'] = dados
                    else:
                        parte.pop('a', None)
                novos.append(parte)
        posicao = fim_run
    # Junta runs vizinhos com exatamente a mesma aparência.
    saida = []
    for run in novos:
        if not run.get('t'):
            continue
        if saida and saida[-1].get('a') == run.get('a'):
            saida[-1]['t'] += run['t']
        else:
            saida.append(run)
    bloco['d'][campo] = saida
    return len(saida)


def _ocorrencias(texto, procurado):
    """Intervalos no texto original para todas as ocorrências, ignorando caixa e acentos."""
    b = _b()
    alvo = b._simples(procurado)
    if not alvo:
        return []
    comandos = [m.span() for m in re.finditer(r'\\[A-Za-z]+', texto)]
    normal, mapa = [], []
    for indice, caractere in enumerate(texto):
        for letra in b._simples(caractere):
            normal.append(letra)
            mapa.append(indice)
    normal = ''.join(normal)
    achados, inicio = [], 0
    while True:
        posicao = normal.find(alvo, inicio)
        if posicao < 0:
            break
        bruto_ini = mapa[posicao]
        bruto_fim = mapa[posicao + len(alvo) - 1] + 1
        while bruto_fim < len(texto) and unicodedata.combining(texto[bruto_fim]):
            bruto_fim += 1
        if not any(bruto_ini < fim and bruto_fim > ini for ini, fim in comandos):
            if not achados or achados[-1] != (bruto_ini, bruto_fim):
                achados.append((bruto_ini, bruto_fim))
        inicio = posicao + len(alvo)
    return achados


def _aplicar_ocorrencias_em_texto(texto, intervalos, cor, marcador):
    for inicio, fim in sorted(intervalos, reverse=True):
        if cor:
            texto, inicio, fim = _aplicar_comando(texto, inicio, fim, 'textcolor', _valor_inline(cor, False))
        if marcador:
            texto, inicio, fim = _aplicar_comando(texto, inicio, fim, 'colorbox', _valor_inline(marcador, True))
    return texto


def _marcar_runs_titulo(bloco, campo, intervalos, cor, marcador):
    runs = _runs_do_titulo(bloco['d'].get(campo), campo)
    if any(re.search(r'\$|\\[A-Za-z]', run['t']) for run in runs):
        raise ValueError('Título com LaTeX ou marcação: a cor por trecho usaria os runs e perderia a fórmula.')
    alteracoes = {}
    if cor:
        alteracoes.update(_atributos_de_cor(cor, False))
    if marcador:
        alteracoes.update(_atributos_de_cor(marcador, True))
    novos, posicao = [], 0
    for run in runs:
        base = _dados_do_run(run)
        for caractere in run['t']:
            dados = copy.deepcopy(base)
            if any(inicio <= posicao < fim for inicio, fim in intervalos):
                dados.update(alteracoes)
            parte = {'t': caractere}
            if dados:
                parte['a'] = dados
            novos.append(parte)
            posicao += 1
    saida = []
    for run in novos:
        if not run.get('t'):
            continue
        if saida and saida[-1].get('a') == run.get('a'):
            saida[-1]['t'] += run['t']
        else:
            saida.append(run)
    bloco['d'][campo] = saida
    return len(intervalos)


def _formatar_trecho_em_slides(projeto, args):
    trecho = str(args.get('trecho') or '')
    if not trecho:
        raise ValueError('Informe o trecho exato a colorir.')
    cor = args.get('cor') or args.get('cor_do_texto') or ''
    marcador = args.get('marcador') or args.get('cor_do_fundo') or ''
    if not cor and not marcador:
        raise ValueError('Informe cor (cor do texto) ou marcador (realce).')
    if cor:
        _atributos_de_cor(cor, False)
    if marcador:
        _atributos_de_cor(marcador, True)
    slides = projeto._slides_da_estilizacao(args.get('slides') or 'todas')
    total, slides_com, blocos_com, avisos = 0, set(), set(), []
    for slide in slides:
        for bloco in slide.get('blocos') or []:
            if bloco.get('T') == 'titulo':
                for campo in ('titulo', 'subtitulo'):
                    valor = bloco.get('d', {}).get(campo)
                    if valor is None:
                        continue
                    try:
                        runs = _runs_do_titulo(valor, campo)
                        intervalos = _ocorrencias(''.join(run['t'] for run in runs), trecho)
                        if not intervalos:
                            continue
                        _marcar_runs_titulo(bloco, campo, intervalos, cor, marcador)
                    except ValueError as erro:
                        avisos.append('%s.%s: %s' % (bloco.get('i'), campo, erro))
                        continue
                    total += len(intervalos)
                    slides_com.add(slide.get('i'))
                    blocos_com.add(bloco.get('i'))
                continue
            for caminho, texto in _folhas(bloco.get('d', {})):
                intervalos = _ocorrencias(texto, trecho)
                if not intervalos:
                    continue
                if any(parte in _ESTRUTURAIS for parte in caminho):
                    avisos.append('.'.join(map(str, caminho)) + ': campo estrutural')
                    continue
                if bloco.get('T') == 'codigo' or bloco.get('T') == 'artigo':
                    continue
                if (bloco.get('T') == 'equacao' and tuple(caminho) == ('latex',)
                        and (bloco.get('d', {}).get('anotacoesEquacao') or {}).get('alvos')):
                    avisos.append('%s.latex: equação com anotações' % bloco.get('i'))
                    continue
                novo = _aplicar_ocorrencias_em_texto(texto, intervalos, cor, marcador)
                _definir(bloco['d'], list(caminho), novo)
                total += len(intervalos)
                slides_com.add(slide.get('i'))
                blocos_com.add(bloco.get('i'))
    if not total:
        mensagem = 'Não encontrei o trecho "%s" nos textos dos slides indicados.' % trecho
        if avisos:
            mensagem += ' ' + '; '.join(avisos[:3])
        raise ValueError(mensagem)
    mensagem = ('%d ocorrência(s) de "%s" formatada(s) em %d bloco(s) de %d slide(s); '
                'o restante do texto ficou igual.' % (total, trecho, len(blocos_com), len(slides_com)))
    if avisos:
        mensagem += ' Ignorado: ' + '; '.join(avisos[:3])
    return mensagem


def _sincronizar_anotacoes(bloco):
    """Se o LaTeX de uma equação anotada mudar, os intervalos deixam de bater."""
    if bloco.get('T') == 'equacao' and (bloco.get('d', {}).get('anotacoesEquacao') or {}).get('alvos'):
        raise ValueError('Esta equação tem anotações posicionadas; colorir o LaTeX deslocaria os alvos. '
                         'Remova ou refaça as anotações antes, ou colora outro campo.')


def _aplicar_em_texto_simples(bloco, caminho, texto, trecho, cor, marcador):
    if any(parte in _ESTRUTURAIS for parte in caminho):
        raise ValueError('Este campo é estrutura, código ou fonte de figura; não aceita marcação de cor de texto.')
    if bloco.get('T') == 'codigo' or caminho[-1:] == ('codigo',) and bloco.get('T') != 'fonte':
        raise ValueError('O campo de código não aceita marcação de cor de texto.')
    if bloco.get('T') == 'equacao' and caminho == ('latex',):
        _sincronizar_anotacoes(bloco)
    if bloco.get('T') == 'artigo':
        raise ValueError('O bloco de artigo tem formatação própria; não edite cor por trecho nele.')
    if texto.count(trecho) != 1:
        raise ValueError('O trecho "%s" aparece %d vez(es) neste campo; informe um trecho único ou outro campo.'
                         % (trecho, texto.count(trecho)))
    inicio = texto.find(trecho)
    fim = inicio + len(trecho)
    if cor:
        texto, inicio, fim = _aplicar_comando(texto, inicio, fim, 'textcolor', _valor_inline(cor, False))
    if marcador:
        texto, inicio, fim = _aplicar_comando(texto, inicio, fim, 'colorbox', _valor_inline(marcador, True))
    return texto


def _eh_titulo(bloco):
    return bloco.get('T') == 'titulo'


def _campo_de_titulo(bloco, campo):
    if not _eh_titulo(bloco):
        return None
    partes = _partes(campo)
    return partes[0] if partes and partes[0] in ('titulo', 'subtitulo') else None


def _escolher_campo(bloco, trecho, campo):
    """(caminho, texto, é_título) do trecho; erro quando não é único."""
    if campo:
        partes = _partes(campo)
        if not partes:
            raise ValueError('Informe o campo do texto.')
        titulo_campo = _campo_de_titulo(bloco, campo)
        if titulo_campo:
            return (titulo_campo,), None, True
        valor = _descer(bloco['d'], partes)
        if isinstance(valor, str):
            return tuple(partes), valor, False
        achados = []
        for caminho, texto in _folhas(valor, tuple(partes)):
            n = texto.count(trecho)
            if n:
                achados.append((caminho, texto, n))
        if len(achados) == 1 and achados[0][2] == 1:
            return achados[0][0], achados[0][1], False
        raise ValueError('O trecho "%s" não está de forma única no campo "%s".' % (trecho, campo))
    achados = []
    if _eh_titulo(bloco):
        for chave in ('titulo', 'subtitulo'):
            valor = bloco['d'].get(chave)
            if valor is None:
                continue
            runs = _runs_do_titulo(valor, chave)
            n = ''.join(run['t'] for run in runs).count(trecho)
            if n:
                achados.append(((chave,), None, n, True))
    for caminho, texto in _folhas(bloco['d']):
        if _eh_titulo(bloco) and caminho and caminho[0] in ('titulo', 'subtitulo'):
            continue
        n = texto.count(trecho)
        if n:
            achados.append((caminho, texto, n, False))
    if not achados:
        raise ValueError('Não encontrei o trecho "%s" nos textos deste bloco.' % trecho)
    if len(achados) > 1:
        raise ValueError('O trecho "%s" aparece em vários campos (%s); informe campo.'
                         % (trecho, ', '.join('.'.join(map(str, a[0])) for a in achados[:6])))
    if achados[0][2] != 1:
        raise ValueError('O trecho "%s" aparece %d vez(es) no campo %s; escolha um trecho único.'
                         % (trecho, achados[0][2], '.'.join(map(str, achados[0][0]))))
    caminho, texto, _, rich = achados[0]
    return caminho, texto, rich


def atalho(frase, tipos_presentes):
    """Pedidos claros de colorir um termo entre aspas em todos os slides, sem depender do modelo."""
    fora = re.sub(r'"[^"]*"|“[^”]*”', ' ', frase)
    if not re.search(r'\b(?:cada slide|de cada slide|todos os slides|todas as slides|em todos os slides|em cada um)\b',
                     fora, re.I):
        return None
    if not re.search(r'\b(?:fa[cç]a|deixe|deixa|pinte|pinta|colora|colore|realce|marque|quero|preciso|pode|poderia)\b',
                     fora, re.I):
        return None
    if re.search(r'\bfundo\b', fora, re.I) or re.search(r'\bmarcador\b', fora, re.I):
        return None
    if re.search(r'\b(?:cor (?:de|do) destaque|cor de destaque|cor do destaque)\b', fora, re.I):
        cor = 'destaque'
    else:
        hexa = re.search(r'#[0-9a-fA-F]{3,8}\b', fora)
        if hexa:
            cor = hexa.group(0)
        else:
            cor = next((nome for nome in ('azul', 'vermelho', 'verde', 'amarelo', 'laranja', 'roxo', 'rosa',
                                          'preto', 'branco', 'cinza', 'turquesa', 'ambar', 'âmbar')
                        if re.search(r'\b%s\b' % re.escape(nome), fora, re.I)), None)
    if not cor:
        return None
    citados = re.findall(r'"([^"]+)"|“([^”]+)”', frase)
    termos = [a or b for a, b in citados]
    if len(termos) != 1 or not termos[0].strip():
        return None
    return 'formatar_trecho_em_slides', {'slides': 'todas', 'trecho': termos[0].strip(), 'cor': cor}


def executar(projeto, nome, args):
    if nome == 'formatar_trecho_em_slides':
        return _formatar_trecho_em_slides(projeto, args)
    if nome != 'formatar_trecho':
        raise ValueError('Ferramenta desconhecida.')
    bloco = projeto._bloco(args['bloco'], args.get('slide'))[1]
    trecho = str(args.get('trecho') or '')
    if not trecho:
        raise ValueError('Informe o trecho exato a colorir.')
    cor = args.get('cor') or args.get('cor_do_texto') or ''
    marcador = args.get('marcador') or args.get('cor_do_fundo') or ''
    if not cor and not marcador:
        raise ValueError('Informe cor (cor do texto) ou marcador (realce).')
    if cor and marcador:
        # Valida as duas antes de alterar qualquer coisa.
        _atributos_de_cor(cor, False)
        _atributos_de_cor(marcador, True)
    caminho, texto, rich = _escolher_campo(bloco, trecho, args.get('campo'))
    if rich:
        _aplicar_no_titulo(bloco, caminho[0], trecho, cor, marcador)
        return 'Trecho "%s" colorido no campo %s (título); o resto ficou igual.' % (trecho, caminho[0])
    novo = _aplicar_em_texto_simples(bloco, caminho, texto, trecho, cor, marcador)
    _definir(bloco['d'], caminho, novo)
    return 'Trecho "%s" colorido no campo %s; o restante do bloco ficou igual.' % (
        trecho, '.'.join(map(str, caminho)))
