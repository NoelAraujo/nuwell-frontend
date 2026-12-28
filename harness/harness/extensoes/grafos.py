"""Grafos, atividade e formas: criar e alterar cada parte sem reescrever o bloco.

Os atalhos de `blocos.py` montam o grafo e o quiz; aqui ficam os ajustes por vértice, ligação, passo e
forma. O que o editor já calcula (TikZ→grafo, gabarito do algoritmo, catálogo de formas) vem do próprio
TypeScript dele, pelo Node, para não haver uma segunda versão.
"""

import functools
import json
import math
import re
import subprocess
from pathlib import Path

from .. import estilos

PROJETO = Path(__file__).resolve().parents[3]

TIPOS = ('grafos', 'atividade', 'formas')
PALAVRAS = (r'graf|v[ée]rtice|\bnós?\b|arest|liga[çc]|caminho|percurso|algoritmo|dijkstra|\bbfs\b|\bdfs\b|\bprim\b|'
            r'kruskal|propaga|tikz|quiz|vota[çc]|enquete|atividade|gabarito|alternativa|op[çc][õo]es|resposta|diagrama|'
            r'desenh|\bformas?\b|fluxograma|esquema|circuito|\b3d\b|cubo|esfera|cilindro|pir[âa]mide|prisma|venn|setas?\b')
# Pedidos sobre partes internas: o ajuste fino do bloco inteiro (colorir etc.) erraria o alvo.
DIRETO = re.compile(r'v[ée]rtice|\bnó\b|arest|liga[çc][ãaõo]|gabarito|alternativa|tikz|diagrama|desenh|\bformas?\b|'
                    r'\b3d\b|cubo|esfera|cilindro|pir[âa]mide|prisma', re.I)

def _nomes_pedidos(frase):
    """"Deixe os nós sem texto", "numere os vértices"... -> valor de `nomes`, ou None."""
    if not re.search(r'\b(n[óo]s|v[ée]rtices)\b', frase, re.I) or re.search(r'\b(crie|criar|monte|adicione)\b', frase, re.I):
        return None
    for nomes, padrao in (('nenhum', r'sem (texto|r[óo]tulo|nome|letra|n[úu]mero)'),
                          ('numeros', r'\bnumer(e|ar)\b|com n[úu]meros'),
                          ('letras', r'com letras|\b(use|usar) letras')):
        if re.search(padrao, frase, re.I):
            return nomes
    return None


def atalho(frase, tipos_presentes):
    """Pedidos que o modelo pequeno erra: rótulo dos nós e atividade de caminho."""
    nomes = _nomes_pedidos(frase) if 'grafos' in tipos_presentes else None
    if nomes:
        return 'grafo_ajustar', {'nomes': nomes}
    tipo = 'custo' if re.search(r'menor custo|mais barato|caminho m[íi]nimo|dijkstra', frase, re.I) else \
        'trechos' if re.search(r'menos (arestas|liga[çc][õo]es|trechos)', frase, re.I) else None
    if not (tipo and 'grafos' in tipos_presentes and re.search(r'\b(atividade|exerc[íi]cio|marqu|marc[ae]|toqu)', frase, re.I)
            and re.search(r'\b(cri[ae]|mont[ae]|fa[çc]a|adicion|ger[ae]|quero|proponha)', frase, re.I)):
        return None
    pontas = re.search(r'\b(?:de|do v[ée]rtice) (\w{1,8}) (?:at[ée]|para|ao?) (?:o )?(\w{1,8})\b', frase)
    return 'grafo_atividade', {'tipo': tipo, **({'origem': pontas[1], 'destino': pontas[2]} if pontas else {})}


# "No quiz, acrescente..." muda o que existe; sem isto o criador de atividades faria outro quiz.
EXISTENTE = re.compile(r'\b(no|na|nesse|neste|nessa|nesta) (quiz|enquete|vota[çc][ãa]o|atividade)\b', re.I)

_f = estilos.funcao
_S, _I, _N, _B = {'type': 'string'}, {'type': 'integer'}, {'type': 'number'}, {'type': 'boolean'}
_L = {'type': 'array', 'items': _S}
_e = lambda *v: {'type': 'string', 'enum': list(v)}
_d = lambda regra, texto: {**regra, 'description': texto}
ALGORITMOS = ('BFS', 'DFS', 'Dijkstra', 'Prim', 'Kruskal', 'Propagação')
ARRANJOS = ('linha', 'coluna', 'circulo', 'grade')

FERRAMENTAS = [
    _f('grafo_vertices', 'Muda, cria (novo) ou remove vértices de um grafo.', {
        'bloco': _S, 'vertices': _d(_L, 'ids, como ["A","B"]; ["todos"] vale para todos'),
        'texto': _d(_S, 'rótulo do nó'), 'cor': _d(_S, 'nome, #rrggbb ou "padrao"'), 'grupo': _d(_I, '1 a 64, cor por grupo'),
        'forma': _e('sphere', 'cube', 'disc', 'cylinder'), 'tamanho': _d(_N, '0.6 a 2'), 'icone': _d(_S, 'um emoji'),
        'x': _N, 'y': _N, 'z': _N, 'fixo': _B, 'modelo': _d(_S, 'arquivo 3D informado pelo professor'),
        'novo': _B, 'remover': _B}, ['vertices']),
    _f('grafo_ligacoes', 'Muda, cria (novo) ou remove arestas de um grafo.', {
        'bloco': _S, 'ligacoes': _d(_L, '["A-B"]; ["todas"] vale para todas'),
        'texto': _d(_S, 'texto livre na aresta; "" esconde; "peso" volta ao número'), 'peso': _N,
        'cor': _d(_S, 'nome, #rrggbb ou "padrao"'), 'novo': _B, 'remover': _B}, ['ligacoes']),
    _f('grafo_ajustar', 'Opções do grafo: algoritmo, demonstração por etapas, direção, pesos, 2D/3D, rótulos, câmera.', {
        'bloco': _S, 'titulo': _S, 'algoritmo': _e(*ALGORITMOS), 'origem': _S, 'destino': _S,
        'modo': _e('construir', 'explorar', 'demonstrar'), 'passo': _d(_I, 'passo mostrado; 0 = início'),
        'por_etapas': _d(_B, 'avança o algoritmo a cada clique do slide'), 'dirigido': _B, 'pesos': _B,
        'plano': _e('2d', '3d'), 'nomes': _e('ids', 'letras', 'numeros', 'nenhum'),
        'layout': _e('auto', 'niveis', 'circulo', 'forca', 'grade'), 'mostrar_distancias': _B,
        'saltos': _d(_I, 'alcance da Propagação'), 'velocidade': _d(_I, 'ms por passo, 150 a 1800'),
        'profundidade': _d(_I, '0 a 100'), 'ocultar_exterior': _B,
        'cor_padrao': _d(_S, 'cor de destaque dos vértices'), 'zoom': _N, 'giro': _N, 'inclinacao': _N,
        'rolagem': _N, 'dx': _N, 'dy': _N, 'dz': _N}),
    _f('grafo_atividade', 'Demonstra um algoritmo no grafo e cria/atualiza a atividade de tocar nos vértices.', {
        'bloco': _S, 'tipo': _e('ordem', 'trechos', 'custo', 'so_demonstrar'), 'algoritmo': _e(*ALGORITMOS),
        'origem': _S, 'destino': _S, 'pergunta': _S}, ['tipo']),
    _f('grafo_de_tikz', 'Transforma a figura TikZ em grafo interativo (ou restaura o desenho original).',
       {'bloco': _S, 'restaurar': _B}),
    _f('atividade_ajustar', 'Muda (ou cria, se não houver) quiz, votação, resposta aberta ou sequência no grafo.', {
        'bloco': _S, 'modalidade': _e('quiz', 'votacao', 'resposta-aberta', 'sequencia-grafo'), 'pergunta': _S,
        'titulo': _S, 'opcoes': _d(_L, 'todas as alternativas'), 'nova_opcao': _S,
        'remover_opcao': _d(_S, 'texto ou número'), 'correta': _d(_S, 'texto ou número da certa'),
        'permite_texto': _B, 'permite_imagem': _B, 'max_caracteres': _I, 'gabarito': _d(_L, 'ids na ordem'),
        'referencias': _d(_L, 'blocos do slide que fazem parte do enunciado'),
        'segundos': _d(_I, 'duração, 30 a 7200'), 'max_alunos': _I}),
    _f('formas_desenhar', 'Desenha um diagrama animado (tela 960x540) ou acrescenta formas a um que já existe. '
       'Formas: circulo, quadrado, arredondado, losango, triangulo, hexagono, estrela, seta, nuvem, banco, documento, '
       'engrenagem, tanque, funil, bequer, erlenmeyer, lenteConv, orbital, texto... Sólidos 3D: cubo, cilindro, '
       'esfera, piramide, prisma.', {
           'itens': {'type': 'array', 'items': {'type': 'object', 'properties': {
               'nome': _S, 'forma': _S, 'texto': _S, 'cor': _S, 'x': _N, 'y': _N, 'largura': _N, 'altura': _N,
               'passo': _d(_I, 'em que passo aparece, desde 1')}, 'required': ['nome']}},
           'ligacoes': _d(_L, '"a>b" seta, "a<>b" dupla, "a--b" linha; texto depois de ":"'),
           'arranjo': _e(*ARRANJOS), 'um_por_passo': _B, 'bloco': _d(_S, 'diagrama existente'), 'slide': _S}, ['itens']),
    _f('formas_mudar', 'Muda uma forma ou ligação do diagrama, no passo escolhido (anima).', {
        'bloco': _S, 'alvo': _d(_S, 'nome, texto, "a>b" ou "todas"'), 'passo': _d(_I, 'desde 1; sem ele, onde nasce'),
        'forma': _S, 'texto': _S, 'cor': _S, 'x': _N, 'y': _N, 'largura': _N, 'altura': _N, 'rotacao': _N,
        'opacidade': _d(_N, '0 a 1'), 'desfoque': _N, 'amorfo': _d(_N, '0 a 1'), 'tamanho_letra': _N, 'negrito': _B,
        'ponta': _e('fim', 'dupla', 'nenhuma'), 'tracejado': _B, 'curva': _N, 'espessura': _N, 'ocultar': _B,
        'remover': _B}, ['alvo']),
    _f('formas_cena', 'Passos da animação e fundo do diagrama.', {
        'bloco': _S, 'passos': _I, 'inserir_depois': _d(_I, 'passo'), 'apagar_passo': _I,
        'fundo': _e('transparente', 'claro', 'escuro'), 'duracao': _d(_N, 'ms da transição, 100 a 5000'),
        'misturar': _B}),
]


# --- Comum --------------------------------------------------------------------

def _blocos():
    from .. import blocos  # blocos.py importa este pacote; a volta só pode ser na hora do uso
    return blocos


def _erro(mensagem):
    raise ValueError(mensagem)


@functools.lru_cache(maxsize=64)
def _node_texto(codigo, entrada):
    try:
        feito = subprocess.run(['node', '-e', codigo], cwd=PROJETO, input=entrada, capture_output=True,
                               text=True, check=True, timeout=60)
    except (OSError, subprocess.SubprocessError):
        _erro('Não foi possível usar o código do editor (Node 22 ou mais novo).')
    return feito.stdout


def _site(modulo, expressao, entrada=None):
    """Avalia `expressao` (com o módulo `m` do editor e a entrada `e`) e devolve o JSON."""
    codigo = ('import(%s).then(m => { const t = require("fs").readFileSync(0, "utf8"); const e = JSON.parse(t || "null");'
              'process.stdout.write(JSON.stringify(%s)); })' % (json.dumps('./src/lib/' + modulo), expressao))
    return json.loads(_node_texto(codigo, json.dumps(entrada, ensure_ascii=False, sort_keys=True)))


def _lista(valor, nome):
    valor = _blocos()._talvez_json(valor)
    if isinstance(valor, str):
        valor = [p.strip() for p in re.split(r'[,;\n]+', valor) if p.strip()]
    if not isinstance(valor, list) or not valor:
        _erro('%s precisa ser uma lista.' % nome)
    return valor


def _num(args, *nomes):
    """Os números informados, convertidos."""
    saida = {}
    for nome in nomes:
        if nome in args:
            valor = _blocos().converter(args[nome], {'type': 'number'})
            if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not math.isfinite(valor):
                _erro('%s precisa ser um número.' % nome)
            saida[nome] = valor
    return saida


def _sim(args, nome):
    valor = _blocos().converter(args.get(nome, False), {'type': 'boolean'})
    if not isinstance(valor, bool):
        _erro('%s precisa ser true ou false.' % nome)
    return valor


def _achar_bloco(p, args, tipo):
    """O bloco citado; sem citação, o único do tipo no slide atual (ou na aula)."""
    if args.get('bloco'):
        slide, bloco = p._bloco(args['bloco'], args.get('slide'))
        if bloco['T'] != tipo:
            _erro('O bloco %s é %s, não %s.' % (bloco['i'], bloco['T'], tipo))
        return slide, bloco
    atual = p._slide(args.get('slide'))
    achados = [(atual, b) for b in atual['blocos'] if b['T'] == tipo]
    if not achados and not args.get('slide') and not p.trava:
        achados = [(s, b) for s in p.slides for b in s['blocos'] if b['T'] == tipo]
    if len(achados) == 1:
        return achados[0]
    if not achados:
        _erro('Não há bloco %s. Crie um antes.' % tipo)
    _erro('Há vários blocos %s: informe bloco (%s).' % (tipo, ', '.join(b['i'] for _, b in achados)))


# --- Grafos -------------------------------------------------------------------

def _ligadas(slide, ident):
    return [b for b in slide['blocos'] if b['T'] == 'atividade' and b['d'].get('modalidade') == 'sequencia-grafo'
            and ident in b['d'].get('referencias', [])]


def _gabarito(grafo, tipo, algoritmo=None):
    ids = _site('blocos/atividade/sequenciaGrafo.ts',
                'm.gabaritoDoAlgoritmo({saltos:2,pesos:false,dirigido:true,algoritmo:"BFS",...e.d}, e.a, e.t)',
                {'d': grafo, 'a': algoritmo or grafo.get('algoritmo', 'BFS'), 't': tipo})
    destino = grafo.get('destino')
    if not ids or (tipo == 'caminho' and ids[-1] != destino):
        _erro('O algoritmo não chega ao destino %s a partir de %s. Ligue os vértices.' % (destino, grafo.get('origem')))
    if tipo == 'ordem' and destino != grafo.get('origem') and destino in ids:
        ids = ids[:ids.index(destino) + 1]
    return ids


def _tipo_da_pergunta(atividade):
    return 'caminho' if re.search(r'caminho|path', atividade.get('pergunta', ''), re.I) else 'ordem'


def _sincronizar(slide, bloco, antes):
    """O gabarito das atividades acompanha o que muda o percurso."""
    chave = lambda d: (_blocos()._o_que_muda_o_percurso(d), [a.get('peso') for a in d.get('arestas', [])])
    if chave(bloco['d']) == chave(antes):
        return ''
    ligadas = _ligadas(slide, bloco['i'])
    for atividade in ligadas:
        atividade['d']['gabarito'] = _gabarito(bloco['d'], _tipo_da_pergunta(atividade['d']))
    return ''.join(' Gabarito de %s: %s.' % (a['i'], ', '.join(a['d']['gabarito'])) for a in ligadas)


def _cor_ou_padrao(valor):
    return None if str(valor).strip().lower() in ('padrao', 'padrão', '') else _blocos()._cor(valor)


def _definir(alvo, campos):
    for chave, valor in campos.items():
        if valor is None:
            alvo.pop(chave, None)
        else:
            alvo[chave] = valor


def _vertices(p, args):
    b = _blocos()
    slide, bloco = _achar_bloco(p, args, 'grafos')
    antes = json.loads(json.dumps(bloco['d']))
    d = bloco['d']
    vertices = d.setdefault('vertices', [])
    ids = [v['id'] for v in vertices]
    pedidos = [str(v.get('id') if isinstance(v, dict) else v).strip() for v in _lista(args['vertices'], 'vertices')]
    if [x.lower() for x in pedidos] == ['todos']:
        pedidos = list(ids)
    if _sim(args, 'novo'):
        repetidos = [i for i in pedidos if i in ids]
        if repetidos:
            _erro('Já existe o vértice %s.' % ', '.join(repetidos))
        for ident in pedidos:  # entra em volta do desenho, sem mexer no que já está posicionado
            raio = max([math.hypot(v['x'], v['y']) for v in vertices] + [4]) + 2
            angulo = 2.4 * len(vertices)
            vertices.append({'id': ident, 'x': round(raio * math.cos(angulo), 2),
                             'y': round(raio * math.sin(angulo), 2), 'z': 0})
    else:
        # o modelo pode citar o rótulo em vez do id
        nomes = {str(v.get('rotulo', '')).lower(): v['id'] for v in vertices if v.get('rotulo')}
        nomes.update({i.lower(): i for i in ids})
        fora = [i for i in pedidos if i.lower() not in nomes]
        if fora:
            _erro('Não existe o vértice %s. Vértices: %s. Para criar, use novo=true.' % (', '.join(fora), ', '.join(ids)))
        pedidos = [i if i in ids else nomes[i.lower()] for i in pedidos]
    if _sim(args, 'remover'):
        d['vertices'] = [v for v in vertices if v['id'] not in pedidos]
        if not d['vertices']:
            _erro('O grafo precisa de pelo menos um vértice.')
        d['arestas'] = [a for a in d.get('arestas', []) if a['de'] not in pedidos and a['para'] not in pedidos]
        restantes = [v['id'] for v in d['vertices']]
        for campo, padrao in (('origem', restantes[0]), ('destino', restantes[-1])):
            if d.get(campo) and d[campo] not in restantes:
                d[campo] = padrao
        for atividade in _ligadas(slide, bloco['i']):
            atividade['d']['gabarito'] = []
        return 'Vértices removidos: %s.%s' % (', '.join(pedidos), _sincronizar(slide, bloco, antes))
    campos = _num(args, 'x', 'y', 'z', 'tamanho')
    if 'grupo' in args:
        campos['grupo'] = int(_num(args, 'grupo')['grupo']) or None
    if 'texto' in args:
        campos['rotulo'] = str(args['texto']) or None
    if 'cor' in args:
        campos['cor'] = _cor_ou_padrao(args['cor'])
    for nome in ('forma', 'icone', 'modelo'):
        if nome in args:
            campos[nome] = str(args[nome]) or None
    if campos.get('modelo') and campos['modelo'] not in p.arquivos:
        _erro('O arquivo "%s" não foi informado pelo professor. Não invente arquivos.' % campos['modelo'])
    if 'fixo' in args:
        campos['fixo'] = _sim(args, 'fixo')
    if not campos and not _sim(args, 'novo'):
        _erro('Informe o que mudar nos vértices (texto, cor, forma, x, y...).')
    for vertice in d['vertices']:
        if vertice['id'] in pedidos:
            _definir(vertice, campos)
    return 'Vértices %s atualizados no grafo %s.%s' % (', '.join(pedidos), bloco['i'], _sincronizar(slide, bloco, antes))


def _ligacoes(p, args):
    slide, bloco = _achar_bloco(p, args, 'grafos')
    antes = json.loads(json.dumps(bloco['d']))
    d = bloco['d']
    arestas = d.setdefault('arestas', [])
    ids = [v['id'] for v in d.get('vertices', [])]
    dirigido = d.get('dirigido', True)
    novo, remover = _sim(args, 'novo'), _sim(args, 'remover')
    pedidas = _lista(args['ligacoes'], 'ligacoes')
    if [str(x).lower() for x in pedidas] == ['todas']:
        alvos = list(arestas)
    else:
        alvos = []
        for item in _blocos()._ler_arestas(pedidas, ids):
            achada = next((a for a in arestas if (a['de'], a['para']) == (item['de'], item['para'])), None)
            if not achada and not dirigido:
                achada = next((a for a in arestas if (a['para'], a['de']) == (item['de'], item['para'])), None)
            if not achada and novo:
                if item['de'] == item['para'] or item['de'] not in ids or item['para'] not in ids:
                    _erro('Ligação inválida. Vértices: %s.' % ', '.join(ids))
                achada = {'de': item['de'], 'para': item['para'], 'peso': item.get('peso', 1)}
                arestas.append(achada)
            if not achada:
                _erro('Não existe a ligação %s-%s. Ligações: %s. Para criar, use novo=true.'
                      % (item['de'], item['para'], ', '.join('%s-%s' % (a['de'], a['para']) for a in arestas)))
            alvos.append(achada)
    if remover:
        d['arestas'] = [a for a in arestas if a not in alvos]
    else:
        campos = _num(args, 'peso')
        if 'cor' in args:
            campos['cor'] = _cor_ou_padrao(args['cor'])
        if 'texto' in args:
            texto = str(args['texto'])
            campos['rotulo'] = None if texto.strip().lower() == 'peso' else texto
        if not campos and not novo:
            _erro('Informe texto, peso ou cor.')
        for aresta in alvos:
            _definir(aresta, campos)
        if 'peso' in campos:
            d['pesos'] = True
    return '%d ligação(ões) %s no grafo %s.%s' % (len(alvos), 'removida(s)' if remover else 'atualizada(s)',
                                                  bloco['i'], _sincronizar(slide, bloco, antes))


_CAMPOS = {'titulo': 'titulo', 'algoritmo': 'algoritmo', 'origem': 'origem', 'destino': 'destino', 'modo': 'modoInicial',
           'plano': 'plano', 'passo': 'passo', 'saltos': 'saltos', 'velocidade': 'velocidade',
           'profundidade': 'profundidade', 'zoom': 'zoom', 'giro': 'giro', 'inclinacao': 'inclinacao',
           'rolagem': 'rolagem', 'dx': 'dx', 'dy': 'dy', 'dz': 'dz', 'por_etapas': 'porEtapas', 'dirigido': 'dirigido',
           'pesos': 'pesos', 'mostrar_distancias': 'mostrarDistancias', 'ocultar_exterior': 'ocultarExterior'}


def _ajustar(p, args):
    b = _blocos()
    slide, bloco = _achar_bloco(p, args, 'grafos')
    antes = json.loads(json.dumps(bloco['d']))
    d = bloco['d']
    if not set(args) - {'bloco', 'slide'}:
        _erro('Informe o que mudar no grafo.')
    regras = b.RAMOS['grafos']['properties']['d']['properties']
    for nome, campo in _CAMPOS.items():
        if nome in args:
            d[campo] = b.converter(args[nome], regras[campo])
    ids = [v['id'] for v in d.get('vertices', [])]
    for campo in ('origem', 'destino'):
        if campo in args and d[campo] not in ids:
            _erro('%s "%s" não é um vértice. Vértices: %s.' % (campo, d[campo], ', '.join(ids)))
    if d.get('dirigido', True) is False and antes.get('dirigido', True):
        pares = [tuple(sorted((a['de'], a['para']))) for a in d.get('arestas', [])]
        if len(pares) != len(set(pares)):
            _erro('Há ligações nos dois sentidos; remova uma antes de tirar a direção.')
    if 'nomes' in args:
        _definir(d, {'nomes': None if args['nomes'] == 'ids' else str(args['nomes'])})
    layout = args.get('layout')
    if not layout and d.get('plano') == '3d' and antes.get('plano') != '3d' and not any(v.get('z') for v in d['vertices']):
        layout = 'forca'  # sem profundidade o 3D fica igual ao 2D
    if layout:
        d['vertices'] = b._posicionar(dict(d, origem=d.get('origem') or ids[0]), str(layout))
    if d.get('plano') == '2d':
        for v in d['vertices']:
            v['z'] = 0
    if 'passo' in args or _sim(args, 'por_etapas'):
        d['modoInicial'] = d.get('modoInicial') if 'modo' in args else 'demonstrar'
    if 'cor_padrao' in args:
        p._aparencia(bloco, {'corSecundaria': _cor_ou_padrao(args['cor_padrao']) or ''})
    return 'Grafo %s ajustado.%s' % (bloco['i'], _sincronizar(slide, bloco, antes))


def _atividade_no_grafo(p, args):
    slide, bloco = _achar_bloco(p, args, 'grafos')
    d = bloco['d']
    tipo = args['tipo']
    if tipo not in ('ordem', 'trechos', 'custo', 'so_demonstrar'):
        _erro('tipo precisa ser ordem, trechos, custo ou so_demonstrar.')
    ids = [v['id'] for v in d.get('vertices', [])]
    for campo, padrao in (('origem', ids[0]), ('destino', ids[-1])):
        d[campo] = str(args.get(campo) or d.get(campo) or padrao)
        if d[campo] not in ids:
            _erro('%s "%s" não é um vértice. Vértices: %s.' % (campo, d[campo], ', '.join(ids)))
    algoritmo = args.get('algoritmo') or {'custo': 'Dijkstra', 'ordem': 'BFS', 'trechos': 'BFS'}.get(tipo) \
        or d.get('algoritmo', 'BFS')
    if algoritmo not in ALGORITMOS:
        _erro('algoritmo precisa ser um de: %s.' % ', '.join(ALGORITMOS))
    d.update(algoritmo=algoritmo, passo=0, modoInicial='demonstrar')
    if algoritmo == 'Dijkstra':
        if any(a['peso'] < 0 for a in d.get('arestas', [])):
            _erro('Dijkstra não aceita peso negativo.')
        d['pesos'] = True
    if tipo == 'so_demonstrar':
        return 'Grafo %s pronto para demonstrar %s de %s a %s.' % (bloco['i'], algoritmo, d['origem'], d['destino'])
    gabarito = _gabarito(d, 'ordem' if tipo == 'ordem' else 'caminho', algoritmo)
    nome = {v['id']: v.get('rotulo') or v['id'] for v in d['vertices']}
    de, ate = nome[d['origem']], nome[d['destino']]
    pergunta = str(args.get('pergunta') or {
        'ordem': 'Marque a ordem de visita da %s de %s até visitar %s.' % (algoritmo, de, ate),
        'trechos': 'Marque o caminho com menos arestas de %s até %s.' % (de, ate),
        'custo': 'Marque o caminho de menor custo de %s até %s.' % (de, ate)}[tipo])
    dados = {'modalidade': 'sequencia-grafo', 'referencias': [bloco['i']], 'pergunta': pergunta, 'gabarito': gabarito}
    ligadas = _ligadas(slide, bloco['i'])
    if ligadas:
        p._preparar(slide, ligadas[0], dados, novo=False)
        atividade = ligadas[0]['i']
    else:
        p._adicionar('atividade', dados, slide['i'])
        atividade = slide['blocos'][-1]['i']
    return 'Atividade %s sobre o grafo %s (%s). Gabarito: %s.' % (atividade, bloco['i'], algoritmo, ', '.join(gabarito))


def _tikz(p, args):
    if _sim(args, 'restaurar'):
        slide, bloco = _achar_bloco(p, args, 'grafos')
        fonte = bloco['d'].get('figuraTikz')
        if not fonte:
            _erro('Este grafo não veio de um desenho TikZ.')
        if _ligadas(slide, bloco['i']):
            _erro('Há uma atividade usando o grafo. Remova-a antes.')
        bloco.update(T='figura', d={'tipo': 'imagem', 'imagem': '', **fonte})
        return 'Desenho TikZ restaurado no bloco %s.' % bloco['i']
    slide, bloco = _achar_bloco(p, args, 'figura')
    d = bloco['d']
    if not d.get('tikz') or d.get('imagem') or d.get('figuraModelo'):
        _erro('O bloco %s não é uma figura TikZ.' % bloco['i'])
    fonte = {'alt': '', 'legenda': '', **{k: d[k] for k in ('tikz', 'alt', 'legenda', 'tikzMotor', 'tikzBibliotecas') if k in d}}
    grafo = _site('blocos/grafos/tikz.ts', 'm.grafoDeTikz(e)', fonte)
    if not grafo:
        _erro('Este TikZ não é um grafo simples (nós com coordenadas ligados por \\draw).')
    bloco.update(T='grafos', d=grafo)
    return 'O bloco %s virou um grafo com vértices %s.' % (bloco['i'], ', '.join(v['id'] for v in grafo['vertices']))


# --- Atividade ----------------------------------------------------------------

def _qual_opcao(valor, opcoes):
    """Número (começa em 1) ou texto da alternativa."""
    texto = str(valor).strip()
    if texto not in opcoes and texto.isdigit() and 1 <= int(texto) <= len(opcoes):
        return int(texto) - 1
    return _blocos()._indice_da_resposta(texto, opcoes)


def _atividade(p, args):
    b = _blocos()
    nova = False
    try:
        slide, bloco = _achar_bloco(p, args, 'atividade')
    except ValueError:
        if args.get('bloco') or not args.get('modalidade'):
            raise
        slide, bloco, nova = p._slide(args.get('slide')), {'d': {}}, True
    atual = bloco['d']
    dados = {}
    for nome, campo in (('modalidade', 'modalidade'), ('pergunta', 'pergunta'), ('titulo', 'titulo')):
        if nome in args:
            dados[campo] = str(args[nome])
    modalidade = dados.get('modalidade', atual.get('modalidade'))
    for nome, campo in (('max_caracteres', 'maxCaracteres'), ('segundos', 'durationSeconds'), ('max_alunos', 'maxStudents')):
        if nome in args:
            dados[campo] = int(_num(args, nome)[nome])
    for nome, campo in (('permite_texto', 'permiteTexto'), ('permite_imagem', 'permiteImagem')):
        if nome in args:
            dados[campo] = _sim(args, nome)
    for nome in ('gabarito', 'referencias'):
        if nome in args:
            dados[nome] = [str(x).strip() for x in _lista(args[nome], nome)]
    opcoes = list(atual.get('opcoes') or [])
    certa = opcoes[atual['indiceCorreto']] if atual.get('indiceCorreto') is not None and opcoes else None
    if 'opcoes' in args:
        opcoes = [str(x) for x in _lista(args['opcoes'], 'opcoes')]
    if 'nova_opcao' in args:
        opcoes.append(str(args['nova_opcao']))
    if 'remover_opcao' in args:
        i = _qual_opcao(args['remover_opcao'], opcoes)
        if opcoes[i] == certa and 'correta' not in args:
            _erro('Essa é a resposta certa. Informe também "correta".')
        del opcoes[i]
    if any(k in args for k in ('opcoes', 'nova_opcao', 'remover_opcao')):
        dados['opcoes'] = opcoes
    if modalidade == 'quiz':
        if 'correta' in args:
            dados['indiceCorreto'] = _qual_opcao(args['correta'], opcoes)
        elif 'opcoes' in dados and certa is not None:
            if certa in opcoes:
                dados['indiceCorreto'] = opcoes.index(certa)
            else:
                _erro('As alternativas mudaram: informe "correta".')
    elif 'correta' in args:
        _erro('Só o quiz tem resposta certa.')
    if not dados:
        _erro('Informe o que mudar na atividade.')
    if nova:
        if 'pergunta' not in dados:
            _erro('Informe a pergunta.')
        p._adicionar('atividade', dados, slide['i'])
        return 'Atividade %s criada no slide %s.' % (slide['blocos'][-1]['i'], slide['i'])
    p._preparar(slide, bloco, dados, novo=False)
    erro = b.nuwell.erro_atividade(bloco['d'], bloco['i'])
    if erro:
        _erro(erro)
    return 'Atividade %s atualizada.' % bloco['i']


# --- Formas -------------------------------------------------------------------

SOLIDOS = ('cubo', 'cilindro', 'esfera', 'piramide', 'prisma')
_FACES = ('frente', 'topo', 'lado', 'corpo', 'brilho')
_APELIDOS = {'retangulo': 'quadrado', 'bola': 'circulo', 'elipse': 'circulo', 'paralelepipedo': 'cubo',
             'bloco': 'cubo', 'caixa': 'cubo', 'decisao': 'losango', 'processo': 'arredondado', 'inicio': 'terminal',
             'cilindro3d': 'cilindro', 'cubo3d': 'cubo', 'esfera3d': 'esfera', 'banco de dados': 'banco'}
_CORES_FORMAS = ('#6fa8ff', '#ff8f8f', '#ffd25e', '#7dd6a0', '#b99cff', '#ff9f5a')
_PASSOS_MAX = 60


def _catalogo():
    return _site('blocos/formas/geometria.ts',
                 '{nomes: m.NOMES, tamanhos: Object.fromEntries(Object.keys(m.BASES).map(k => [k, m.tamanhoInicial(k)]))}')


def _forma(valor):
    b = _blocos()
    alvo = b._simples(valor)
    alvo = _APELIDOS.get(alvo, alvo)
    if alvo in SOLIDOS or alvo == 'texto':
        return alvo
    catalogo = _catalogo()
    for chave in catalogo['tamanhos']:
        if alvo in (chave.lower(), b._simples(catalogo['nomes'].get(chave, chave))):
            return chave
    _erro('Forma "%s" não existe. Formas: %s. Sólidos: %s.' % (valor, ', '.join(catalogo['tamanhos']), ', '.join(SOLIDOS)))


def _slug(valor):
    texto = re.sub(r'[^a-z0-9]+', '-', _blocos()._simples(valor)).strip('-')[:30]
    return texto if re.match(r'[a-z]', texto) else 'f-%s' % (texto or '1')


def _tom(cor, quanto):
    """Clareia (quanto > 0) ou escurece uma cor #rrggbb."""
    fim = 255 if quanto > 0 else 0
    return '#' + ''.join('%02x' % round(int(cor[i:i + 2], 16) * (1 - abs(quanto)) + fim * abs(quanto)) for i in (1, 3, 5))


def _livre(pontos):
    """Polígono em coordenadas da tela -> desenho livre (mesma reamostragem de 120 pontos do editor)."""
    xs, ys = [x for x, _ in pontos], [y for _, y in pontos]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    rx, ry = max((max(xs) - min(xs)) / 2, 1), max((max(ys) - min(ys)) / 2, 1)
    v = [((x - cx) / rx, (y - cy) / ry) for x, y in pontos]
    lados = [math.dist(a, v[(i + 1) % len(v)]) for i, a in enumerate(v)]
    total, saida, i, antes = sum(lados), [], 0, 0
    for k in range(120):
        d = k / 120 * total
        while i < len(v) - 1 and antes + lados[i] <= d + 1e-9:
            antes += lados[i]
            i += 1
        a, c = v[i], v[(i + 1) % len(v)]
        t = (d - antes) / lados[i] if lados[i] else 0
        saida.append([round(a[0] + (c[0] - a[0]) * t, 4), round(a[1] + (c[1] - a[1]) * t, 4)])
    return {'forma': 'livre', 'x': round(cx, 1), 'y': round(cy, 1), 'rx': round(rx, 1), 'ry': round(ry, 1),
            'desenho': saida}


def _solido(tipo, x, y, largura, altura, cor):
    """[(face, estado)] de um sólido em perspectiva, com a face principal primeiro."""
    esq, dir_, topo, base = x - largura / 2, x + largura / 2, y - altura / 2, y + altura / 2
    p = min(largura, altura) * 0.25  # profundidade aparente
    face = lambda pontos, tom: {**_livre(pontos), 'cor': _tom(cor, tom)}
    elipse = lambda cx, cy, rx, ry, tom, **extra: {'forma': 'circulo', 'x': round(cx, 1), 'y': round(cy, 1),
                                                   'rx': round(rx, 1), 'ry': round(ry, 1), 'cor': _tom(cor, tom), **extra}
    if tipo == 'cubo':
        return [('frente', face([(esq, topo + p), (dir_ - p, topo + p), (dir_ - p, base), (esq, base)], 0)),
                ('topo', face([(esq + p, topo), (dir_, topo), (dir_ - p, topo + p), (esq, topo + p)], 0.35)),
                ('lado', face([(dir_ - p, topo + p), (dir_, topo), (dir_, base - p), (dir_ - p, base)], -0.3))]
    if tipo == 'prisma':
        return [('frente', face([(esq, base), ((esq + dir_ - p) / 2, topo + p), (dir_ - p, base)], 0)),
                ('lado', face([((esq + dir_ - p) / 2, topo + p), ((esq + dir_ + p) / 2, topo), (dir_, base - p),
                               (dir_ - p, base)], -0.3))]
    if tipo == 'piramide':
        return [('frente', face([(x, topo), (x + largura * 0.1, base), (esq, base - p)], 0)),
                ('lado', face([(x, topo), (dir_, base - p), (x + largura * 0.1, base)], -0.3))]
    if tipo == 'esfera':
        r = min(largura, altura) / 2
        return [('corpo', elipse(x, y, r, r, 0)),
                ('brilho', elipse(x - r * 0.3, y - r * 0.35, r * 0.35, r * 0.28, 0.65, blur=8, op=0.8))]
    arco = lambda cx, cy, rx, ry, a, c: [(cx + rx * math.cos(a + (c - a) * i / 16), cy + ry * math.sin(a + (c - a) * i / 16))
                                         for i in range(17)]
    if largura > altura * 1.3:  # deitado: resistor, tubo, eixo
        rx, ry = altura * 0.18, altura / 2
        corpo = [(esq + rx, topo), (dir_ - rx, topo)] + arco(dir_ - rx, y, rx, ry, -math.pi / 2, -3 * math.pi / 2) \
            + [(esq + rx, base)] + arco(esq + rx, y, rx, ry, math.pi / 2, 3 * math.pi / 2)
        return [('corpo', face(corpo, -0.1)), ('topo', elipse(dir_ - rx, y, rx, ry, 0.35))]
    rx, ry = largura / 2, largura * 0.18
    corpo = [(esq, topo + ry)] + arco(x, topo + ry, rx, ry, math.pi, 0) + [(dir_, base - ry)] \
        + arco(x, base - ry, rx, ry, 0, math.pi)
    return [('corpo', face(corpo, -0.1)), ('topo', elipse(x, topo + ry, rx, ry, 0.35))]


def _posicoes(n, arranjo):
    if arranjo == 'circulo':
        return [(480 + 300 * math.cos(2 * math.pi * i / n - math.pi / 2),
                 270 + 185 * math.sin(2 * math.pi * i / n - math.pi / 2)) for i in range(n)]
    colunas = {'linha': n, 'coluna': 1}.get(arranjo) or max(1, math.ceil(math.sqrt(n * 16 / 9)))
    linhas = math.ceil(n / colunas)
    return [(960 * (i % colunas + 0.5) / colunas, 540 * (i // colunas + 0.5) / linhas) for i in range(n)]


def _estado(elemento, passo):
    """Estado no passo interno (começa em 0)."""
    s = dict(elemento.get('base', {}))
    for i in range(elemento.get('nasce', 0) + 1, passo + 1):
        s.update(elemento.get('mud', {}).get(str(i), {}))
    return s


def _gravar(elemento, passo, campos):
    if passo <= elemento.get('nasce', 0):
        elemento.setdefault('base', {}).update(campos)
    else:
        elemento.setdefault('mud', {}).setdefault(str(passo), {}).update(campos)


def _principal(formas, nome):
    """A forma que representa o nome: ela mesma, ou a face principal de um sólido."""
    ids = {f['id'] for f in formas}
    for ident in (nome, _slug(nome), _slug(nome) + '-frente', _slug(nome) + '-corpo'):
        if ident in ids:
            return ident
    achada = next((f['id'] for f in formas
                   if _blocos()._simples(f.get('base', {}).get('rotulo', '')) == _blocos()._simples(nome)), None)
    return achada


def _ler_ligacao(texto):
    achado = re.fullmatch(r'\s*(.+?)\s*(<->|<>|->|>|--)\s*([^:]+?)\s*(?::\s*(.*))?', str(texto))
    if not achado:
        _erro('Ligação inválida: "%s". Use "a>b", "a<>b" ou "a--b", com ":texto" se quiser.' % texto)
    de, sinal, para, rotulo = achado.groups()
    ponta = {'<>': 'dupla', '<->': 'dupla', '--': 'nenhuma'}.get(sinal, 'fim')
    return de, para, ponta, rotulo


def _desenhar(p, args):
    b = _blocos()
    itens = b._talvez_json(args['itens'])
    if not isinstance(itens, list) or not itens:
        _erro('itens precisa ser uma lista, como [{"nome":"a","forma":"circulo","texto":"A"}].')
    arranjo = args.get('arranjo') or ('linha' if len(itens) <= 4 else 'grade')
    if arranjo not in ARRANJOS:
        _erro('arranjo precisa ser um de: %s.' % ', '.join(ARRANJOS))
    bloco = None
    if args.get('bloco'):
        slide, bloco = _achar_bloco(p, args, 'formas')
    d = bloco['d'] if bloco else {'passos': 1, 'formas': [], 'ligacoes': []}
    formas, ligacoes = d.setdefault('formas', []), d.setdefault('ligacoes', [])
    usados = {e['id'] for e in formas + ligacoes}
    um_por_passo = _sim(args, 'um_por_passo')
    inicio = d.get('passos', 1) if um_por_passo and formas else 0
    posicoes = _posicoes(len(itens), arranjo)
    celula = 960 / max(1, len(itens) if arranjo == 'linha' else math.ceil(math.sqrt(len(itens) * 16 / 9)))
    nomes, nascidos = [], {}
    for i, item in enumerate(itens):
        item = {'nome': item} if isinstance(item, str) else item
        if not isinstance(item, dict):
            _erro('Cada item precisa de nome e forma.')
        nome = _slug(item.get('nome') or item.get('texto') or 'f%d' % (i + 1))
        tipo = _forma(item.get('forma') or 'arredondado')
        if nome in usados or any(('%s-%s' % (nome, face)) in usados for face in _FACES):
            _erro('Já existe a forma "%s". Use outro nome, ou formas_mudar.' % nome)
        n = _num(item, 'x', 'y', 'largura', 'altura', 'passo')
        nasce = int(n['passo']) - 1 if 'passo' in n else inicio + i if um_por_passo else 0
        if not 0 <= nasce < _PASSOS_MAX:
            _erro('passo vai de 1 a %d.' % _PASSOS_MAX)
        cor = b._cor(item['cor']) if item.get('cor') else _CORES_FORMAS[(len(formas) + i) % len(_CORES_FORMAS)]
        x, y = n.get('x', round(posicoes[i][0])), n.get('y', round(posicoes[i][1]))
        texto = str(item.get('texto', ''))
        largura = n.get('largura', min(180, celula * 0.7))
        if tipo in SOLIDOS:
            altura = n.get('altura', largura * (1.4 if tipo == 'cilindro' else 1))
            partes = _solido(tipo, x, y, largura, altura, cor)
            partes = [('%s-%s' % (nome, face), s) for face, s in partes]
            if texto:
                partes[0][1]['rotulo'] = texto
        elif tipo == 'texto':
            partes = [(nome, {'forma': 'texto', 'x': x, 'y': y, 'rotulo': texto or str(item.get('nome')),
                              'cor': b._cor(item['cor']) if item.get('cor') else 'auto'})]
        else:
            base = _catalogo()['tamanhos'][tipo]
            rx = n['largura'] / 2 if 'largura' in n else min(base['rx'], largura / 2)
            ry = n['altura'] / 2 if 'altura' in n else base['ry'] * rx / base['rx']
            partes = [(nome, {'forma': tipo, 'x': x, 'y': y, 'rx': round(rx, 1), 'ry': round(ry, 1), 'cor': cor,
                              'rotulo': texto})]
        for ident, estado in partes:
            formas.append({'id': ident, 'nasce': nasce, 'base': estado, 'mud': {}})
            usados.add(ident)
        nomes.append(nome)
        nascidos[partes[0][0]] = nasce
        d['passos'] = max(d.get('passos', 1), nasce + 1)
    for texto in _lista(args['ligacoes'], 'ligacoes') if args.get('ligacoes') else []:
        de, para, ponta, rotulo = _ler_ligacao(texto)
        pontas = [_principal(formas, de), _principal(formas, para)]
        if None in pontas:
            _erro('A ligação "%s" cita uma forma que não existe.' % texto)
        n = 1
        while 'l%d' % n in usados:
            n += 1
        usados.add('l%d' % n)
        nasce = max(next(f.get('nasce', 0) for f in formas if f['id'] == x) for x in pontas)
        ligacoes.append({'id': 'l%d' % n, 'de': pontas[0], 'para': pontas[1], 'nasce': nasce,
                         'base': {'ponta': ponta, **({'rotulo': rotulo} if rotulo else {})}, 'mud': {}})
    if bloco:
        return 'Acrescentado ao diagrama %s: %s (%d passos).' % (bloco['i'], ', '.join(nomes), d['passos'])
    p._adicionar('formas', d, args.get('slide'))
    slide = p._slide(args.get('slide'))
    return 'Diagrama %s criado com %s (%d passos).' % (slide['blocos'][-1]['i'], ', '.join(nomes), d['passos'])


def _alvos(d, alvo):
    formas, ligacoes = d.get('formas', []), d.get('ligacoes', [])
    alvo = str(alvo).strip()
    if alvo.lower() in ('todas', 'todos', 'tudo'):
        return list(formas), []
    exatas = [e for e in formas + ligacoes if e['id'] == alvo]
    if not exatas:
        solido = {'%s-%s' % (_slug(alvo), face) for face in _FACES}
        exatas = [f for f in formas if f['id'] == _slug(alvo)] or [f for f in formas if f['id'] in solido]
    if not exatas and re.search(r'<>|->|>|--', alvo):
        de, para, _, _ = _ler_ligacao(alvo)
        pontas = (_principal(formas, de), _principal(formas, para))
        exatas = [x for x in ligacoes if (x['de'], x['para']) == pontas]
    if not exatas:
        simples = _blocos()._simples
        exatas = [e for e in formas + ligacoes if simples(e.get('base', {}).get('rotulo', '')) == simples(alvo)]
    if not exatas:
        _erro('Não há "%s" no diagrama. Formas: %s. Ligações: %s.' % (
            alvo, ', '.join(f['id'] for f in formas), ', '.join('%s>%s' % (x['de'], x['para']) for x in ligacoes)))
    return [e for e in exatas if 'de' not in e], [e for e in exatas if 'de' in e]


def _mudar(p, args):
    b = _blocos()
    slide, bloco = _achar_bloco(p, args, 'formas')
    d = bloco['d']
    formas, ligacoes = _alvos(d, args['alvo'])
    elementos = formas + ligacoes
    passo = int(_num(args, 'passo')['passo']) - 1 if 'passo' in args else None
    if passo is not None:
        if not 0 <= passo < _PASSOS_MAX:
            _erro('passo vai de 1 a %d.' % _PASSOS_MAX)
        d['passos'] = max(d.get('passos', 1), passo + 1)
    quando = lambda e: e.get('nasce', 0) if passo is None else max(passo, e.get('nasce', 0))
    if _sim(args, 'remover'):
        ids = {e['id'] for e in elementos}
        if passo is None or all(passo <= e.get('nasce', 0) for e in elementos):
            d['formas'] = [f for f in d.get('formas', []) if f['id'] not in ids]
            vivas = {f['id'] for f in d['formas']}
            d['ligacoes'] = [x for x in d.get('ligacoes', []) if x['id'] not in ids
                             and x['de'] in vivas and x['para'] in vivas]
            return 'Removido do diagrama %s: %s.' % (bloco['i'], ', '.join(sorted(ids)))
        args = {**args, 'ocultar': True}
    n = _num(args, 'x', 'y', 'largura', 'altura', 'rotacao', 'opacidade', 'desfoque', 'amorfo', 'tamanho_letra',
             'curva', 'espessura')
    comuns = {}
    if 'ocultar' in args:
        comuns['oculto'] = _sim(args, 'ocultar')
    if 'opacidade' in n:
        comuns['op'] = n['opacidade']
    de_forma = {campo: n[nome] for nome, campo in (('rotacao', 'rot'), ('desfoque', 'blur'), ('amorfo', 'amorfo'),
                                                   ('tamanho_letra', 'tam')) if nome in n}
    if 'negrito' in args:
        de_forma['negrito'] = _sim(args, 'negrito')
    de_ligacao = {campo: n[nome] for nome, campo in (('curva', 'curva'), ('espessura', 'esp')) if nome in n}
    if 'ponta' in args:
        de_ligacao['ponta'] = str(args['ponta'])
    if 'tracejado' in args:
        de_ligacao['tracejado'] = _sim(args, 'tracejado')
    if (de_ligacao and not ligacoes) or ((de_forma or 'forma' in args) and not formas):
        _erro('Essa opção não serve para o alvo (ponta/tracejado/curva são de ligação; forma/rotação, de forma).')
    nova = _forma(args['forma']) if 'forma' in args else None
    if nova in SOLIDOS:
        _erro('Para um sólido 3D, remova a forma e desenhe com formas_desenhar.')
    cor = None
    if 'cor' in args:
        cor = 'auto' if str(args['cor']).lower() == 'auto' else b._cor(args['cor'])
    solido = len(formas) > 1 and formas[0]['id'].rsplit('-', 1)[-1] in _FACES and str(args['alvo']).lower() != 'todas'
    estados = [_estado(f, quando(f)) for f in formas]
    # Um conjunto (sólido) se move e cresce como uma peça só.
    geo = [(s.get('x', 480), s.get('y', 270), s.get('rx', 110), s.get('ry', 110)) for s in estados]
    mover = {}
    if formas and any(k in n for k in ('x', 'y', 'largura', 'altura')):
        x0, x1 = min(x - rx for x, _, rx, _ in geo), max(x + rx for x, _, rx, _ in geo)
        y0, y1 = min(y - ry for _, y, _, ry in geo), max(y + ry for _, y, _, ry in geo)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        fx = n['largura'] / (x1 - x0) if 'largura' in n else 1
        fy = n['altura'] / (y1 - y0) if 'altura' in n else 1
        for f, (x, y, rx, ry) in zip(formas, geo):
            mover[f['id']] = {'x': round(n.get('x', cx) + (x - cx) * fx, 1), 'y': round(n.get('y', cy) + (y - cy) * fy, 1),
                              **({'rx': round(rx * fx, 1)} if 'largura' in n else {}),
                              **({'ry': round(ry * fy, 1)} if 'altura' in n else {})}
    if not (comuns or de_forma or de_ligacao or mover or nova or cor or 'texto' in args):
        _erro('Informe o que mudar.')
    for i, f in enumerate(formas):
        campos = {**comuns, **de_forma, **mover.get(f['id'], {})}
        if nova:
            campos['forma'] = nova
        if cor:
            tom = {'topo': 0.35, 'lado': -0.3, 'brilho': 0.65}.get(f['id'].rsplit('-', 1)[-1], 0) if solido else 0
            campos['cor'] = _tom(cor, tom) if tom and cor != 'auto' else cor
        if 'texto' in args and (not solido or i == 0):
            campos['rotulo'] = str(args['texto'])
        if campos:
            _gravar(f, quando(f), campos)
    for x in ligacoes:
        campos = {**comuns, **de_ligacao}
        if cor:
            campos['cor'] = cor
        if 'texto' in args:
            campos['rotulo'] = str(args['texto'])
        if campos:
            _gravar(x, quando(x), campos)
    onde = '' if passo is None else ' no passo %d' % (passo + 1)
    return 'Diagrama %s: %s alterado%s.' % (bloco['i'], ', '.join(e['id'] for e in elementos), onde)


def _reindexar(d, a_partir, desvio):
    for e in d.get('formas', []) + d.get('ligacoes', []):
        e['mud'] = {str(int(k) + desvio if int(k) >= a_partir else int(k)): v for k, v in e.get('mud', {}).items()}
        if e.get('nasce', 0) >= a_partir:
            e['nasce'] = e.get('nasce', 0) + desvio


def _cena(p, args):
    slide, bloco = _achar_bloco(p, args, 'formas')
    d = bloco['d']
    if not set(args) - {'bloco', 'slide'}:
        _erro('Informe o que mudar.')
    total = d.get('passos', 1)
    if 'inserir_depois' in args:
        k = int(_num(args, 'inserir_depois')['inserir_depois'])
        if not 1 <= k <= total < _PASSOS_MAX:
            _erro('inserir_depois vai de 1 a %d.' % total)
        _reindexar(d, k, 1)
        total += 1
    if 'apagar_passo' in args:
        k = int(_num(args, 'apagar_passo')['apagar_passo']) - 1
        if not (total > 1 and 0 <= k < total):
            _erro('O diagrama tem %d passo(s); não dá para apagar esse.' % total)
        if k == total - 1:
            for campo in ('formas', 'ligacoes'):
                d[campo] = [e for e in d.get(campo, []) if e.get('nasce', 0) != k]
        # As mudanças do passo apagado passam ao seguinte, como no editor.
        for e in d.get('formas', []) + d.get('ligacoes', []):
            mud = e.setdefault('mud', {})
            resto = mud.pop(str(k), {})
            if e.get('nasce', 0) == k:
                e.setdefault('base', {}).update(mud.pop(str(k + 1), {}))
            elif resto and k < total - 1:
                mud[str(k + 1)] = {**resto, **mud.get(str(k + 1), {})}
        _reindexar(d, k + 1, -1)
        total -= 1
    if 'passos' in args:
        novo = int(_num(args, 'passos')['passos'])
        usado = 1 + max([e.get('nasce', 0) for e in d.get('formas', []) + d.get('ligacoes', [])]
                        + [int(k) for e in d.get('formas', []) + d.get('ligacoes', []) for k in e.get('mud', {})] + [0])
        if not usado <= novo <= _PASSOS_MAX:
            _erro('passos vai de %d a %d (use apagar_passo para tirar conteúdo).' % (usado, _PASSOS_MAX))
        total = novo
    d['passos'] = total
    if 'fundo' in args:
        d['fundo'] = str(args['fundo'])
    if 'duracao' in args:
        d['duracao'] = _num(args, 'duracao')['duracao']
    if 'misturar' in args:
        d['misturar'] = _sim(args, 'misturar')
    return 'Diagrama %s: %d passo(s).' % (bloco['i'], total)


_EXECUTAR = {'grafo_vertices': _vertices, 'grafo_ligacoes': _ligacoes, 'grafo_ajustar': _ajustar,
             'grafo_atividade': _atividade_no_grafo, 'grafo_de_tikz': _tikz, 'atividade_ajustar': _atividade,
             'formas_desenhar': _desenhar, 'formas_mudar': _mudar, 'formas_cena': _cena}


def executar(projeto, nome, args):
    return _EXECUTAR[nome](projeto, args)
