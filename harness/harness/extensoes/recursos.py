"""Qualquer campo e subcampo do formato, em duas ferramentas: ver_campos (descobrir) e definir_campo (gravar).

Os nomes e valores saem do esquema do editor, então um recurso novo do site aparece aqui sozinho.
Os layouts prontos vêm de `src/lib/deck/presets.ts`, o mesmo arquivo que o editor usa.
"""

import copy
import json
import re
import subprocess

from .. import estilos

TIPOS = ('titulo', 'tabela', 'equacao', 'codigo', 'figura', 'video', 'relogio', 'timeline', 'comparacao',
         'dispositivo', 'dinamico', 'vazado', 'objeto3d')
PALAVRAS = (r'gr[aá]fico|mapa de calor|heatmap|anota|coment|marca|legenda|sangria|v[eé]u|foco|margem|fundo|anima'
            r'|transi|etapa|layout|grade|notas|rodap|cr[eé]dito|se[cç][aã]o|refer[eê]ncia|c[aâ]mera|r[oó]tulo'
            r'|moldura|paleta|execut|digit|configur|propriedade|recurso|op[cç][aã]o|tabela|equa[cç]|c[oó]digo'
            r'|figura|v[ií]deo|timeline|linha do tempo|compara|dispositivo|din[aâ]mico|vazado|objeto 3d'
            r'|cron[oô]metro|rel[oó]gio|apare[cç]|desliz|surg|sombra|aparelho|estilo|subt[ií]tulo')

# Coisas diferentes que um pedido pode mudar. Duas delas na mesma frase já não são um ajuste só.
_ASSUNTOS = [re.compile(p, re.I) for p in (
    r'gr[aá]fico', r'mapa de calor|heatmap', r'zebra', r'\bt[ií]tulo\b|chamad[ao]', r'subt[ií]tulo', r'margem',
    r'rodap', r'\bfundo\b', r'opacidade', r'desfoque', r'cron[oô]metro|rel[oó]gio', r'\bautor\b', r'aparelho',
    r'\bcor\b', r'sombra', r'\bestilo\b', r'paleta', r'legenda', r'numera', r'linhas? \d', r'-?\d+\s*(at[eé]|a)\s*-?\d+',
    r'orienta[cç]', r'\bcanto\b|posi[cç][aã]o')]
# Subrecursos que os ajustes de um passo só não alcançam.
_SO_AQUI = re.compile(r'linha de refer|anota[cç]|coment[aá]rio|\blayout\b|v[eé]u', re.I)


def detalhado(frase):
    """O pedido precisa do caminho completo: os atalhos sem modelo e o ajuste fino fariam só uma parte."""
    fora = re.sub(r'["“][^"”]*["”]', ' ', frase or '')
    if fora.strip().endswith('?'):  # pergunta é conversa
        return False
    return bool(_SO_AQUI.search(fora)) or sum(1 for p in _ASSUNTOS if p.search(fora)) > 1

_ALVO = {'type': 'string', 'description': 'id do bloco, "slide", "todos" (os slides) ou "aula"'}
FERRAMENTAS = [
    estilos.funcao('ver_campos', 'Lista os campos e subcampos que existem (gráficos, anotações, legendas, margens, '
                   'animação, layout...). Chame antes de definir_campo.',
                   {'alvo': {'type': 'string', 'description': 'tipo ou id de bloco, "slide" ou "aula"'},
                    'campo': {'type': 'string', 'description': 'para abrir um campo {...}, ex: grafico.series'}},
                   ['alvo']),
    estilos.funcao('definir_campo', 'Grava um campo ou subcampo pelo caminho, ex: campo="grafico.tipo". '
                   'Em listas use o número (eventos.2.titulo), + para acrescentar ou * para todos.',
                   {'alvo': _ALVO, 'campo': {'type': 'string'},
                    'valor': {'type': 'string', 'description': 'texto, número, true/false ou JSON; null apaga'},
                    'slide': {'type': 'string', 'description': 'id ou número; vazio = slide atual'}},
                   ['alvo', 'campo']),
]

FIXOS = ('f', 'v', 'i', 'T')  # identidade do registro: o harness é quem escreve
_APELIDOS_AULA = {'titulo': 't', 'largura': 'sw', 'altura': 'sh'}
_GRADE = ('base', 'colunas', 'linhas', 'areas', 'rolagem', 'vagas', 'unificacoes')
# Irmãos obrigatórios de um objeto que ainda não existe.
_PADROES = {'transicao': {'transition': 'fade', 'speed': 1}, 'fundo': {'tipo': 'cor'}, 'animacao': {'mode': 'reveal'}}
_LIGAM = ('grafico', 'mapaCalor', 'heatmap')  # só aparecem na tela com ativo=true
_MAXIMO = 2400
_DE_COR = ('cor', 'color', 'acento', 'accent', 'borda', 'background', 'manchas')


def _erro(mensagem):
    raise ValueError(mensagem)


def _blocos():
    from .. import blocos  # importado depois: blocos.py importa este pacote
    return blocos


# --- O esquema como árvore de caminhos ----------------------------------------

def _variantes(regra, raiz):
    """As formas simples que uma regra pode tomar: resolve $ref, abre oneOf e junta allOf."""
    regra, raiz = _blocos()._resolver(regra, raiz)
    escolhas = regra.get('oneOf') or regra.get('anyOf')
    if escolhas:
        return [v for sub in escolhas for v in _variantes(sub, raiz)]
    if 'allOf' in regra:
        base = {k: v for k, v in regra.items() if k != 'allOf'}
        partes = [v for sub in regra['allOf'] for v in _variantes(sub, raiz)]
        for parte, _ in partes:
            for chave, valor in parte.items():
                if chave == 'properties':
                    base['properties'] = {**valor, **base.get('properties', {})}
                elif chave == 'required':
                    base['required'] = list(dict.fromkeys(base.get('required', []) + valor))
                else:
                    base.setdefault(chave, valor)
        raiz = partes[0][1] if partes else raiz
        regra = base
    return [(regra, raiz)]


def _e_lista(variantes):
    return any(r.get('type') == 'array' for r, _ in variantes)


def _itens(variantes):
    achados = []
    for regra, raiz in variantes:
        if regra.get('type') != 'array':
            continue
        for sub in [regra.get('items'), *regra.get('prefixItems', [])]:
            if isinstance(sub, dict):
                achados += _variantes(sub, raiz)
    return achados


def _objetos(variantes):
    """As formas com campos, atravessando as listas."""
    achados = []
    for regra, raiz in variantes:
        if regra.get('properties') or isinstance(regra.get('additionalProperties'), dict):
            achados.append((regra, raiz))
        if regra.get('type') == 'array':
            achados += _objetos(_itens([(regra, raiz)]))
    return achados


def filhos(variantes):
    """nome do subcampo -> variantes dele. '*' é chave livre."""
    campos = {}
    for regra, raiz in _objetos(variantes):
        pares = list(regra.get('properties', {}).items())
        if isinstance(regra.get('additionalProperties'), dict):
            pares.append(('*', regra['additionalProperties']))
        for nome, sub in pares:
            campos.setdefault(nome, []).extend(_variantes(sub, raiz))
    return campos


def _extras(variantes):
    """Campos livres aceitos por additionalProperties: true ou por um esquema de objeto."""
    saida = []
    for regra, raiz in variantes:
        extra = regra.get('additionalProperties')
        if isinstance(extra, dict):
            saida += _variantes(extra, raiz)
        elif extra is True:
            saida.append(({}, raiz))
    return saida


_SIM = {'type': 'boolean'}
_PORCENTO = {'type': 'number', 'minimum': 0, 'maximum': 100}


def _objeto(**campos):
    return {'type': 'object', 'properties': campos}


def _cfg_fora_do_esquema():
    """Ajustes que o editor salva em `cfg` e o esquema aceita sem descrever (deck/configuracoesDeck.ts)."""
    slide = _blocos().RAMOS['slide']['properties']['d']['properties']
    return {
        **{nome: _SIM for nome in ('alturaAcompanha', 'conteudoPodePassar', 'rolarAntesDeAvancar', 'mostrarContador',
                                   'mostrarRotulos', 'entropia', 'autoEmbed', 'pdfNormalizarZoom')},
        'cronometro': _objeto(ativo=_SIM, avancarAuto=_SIM, segundos={'type': 'integer', 'minimum': 1, 'maximum': 7200},
                              modo={'enum': ['duration', 'end-time']},
                              horarioFim={'type': 'string', 'pattern': r'^\d{2}:\d{2}$'}),
        'execucaoCodigo': _objeto(remota=_SIM, unkernel=_SIM),
        'animacao': slide['animacao'],
        'entorno': _objeto(intensidade=_PORCENTO, imagem={'type': 'string'}, tamanhoImagem=_PORCENTO,
                           opacidadeImagem=_PORCENTO,
                           posicaoImagem={'enum': ['top-left', 'top-right', 'bottom-left', 'bottom-right']}),
    }


def raiz_de(alvo):
    """As variantes de 'aula', 'slide' ou de um tipo de bloco, já com os nomes que o modelo usa."""
    b = _blocos()
    if alvo == 'aula':
        props = b.RAMOS[None]['properties']
        juntos = {k: props[k] for k in ('t', 'sw', 'sh')}
        for grupo in ('cfg', 'ap', 'm'):
            for regra, _ in _variantes(props[grupo], b.ESQUEMA):
                juntos.update(regra.get('properties', {}))
        juntos.update(_cfg_fora_do_esquema())
        return [({'type': 'object', 'properties': juntos}, b.ESQUEMA)]
    if alvo == 'slide':
        props = b.RAMOS['slide']['properties']
        juntos = dict(props['d']['properties'])
        for regra, _ in _variantes(props['g'], b.ESQUEMA):
            juntos.update(regra.get('properties', {}))
        return [({'type': 'object', 'properties': juntos}, b.ESQUEMA)]
    props = b.RAMOS[alvo]['properties']
    juntos = {}
    for regra, _ in _variantes(props['d'], b.ESQUEMA):
        juntos.update(regra.get('properties', {}))
    juntos.update({k: props[k] for k in ('aparencia', 'pos', 'pinned', 'grupo', 'abreEspaco') if k in props})
    return [({'type': 'object', 'properties': juntos}, b.ESQUEMA)]


def _chaves(regra):
    """"{quando, titulo, texto}": os nomes já à vista poupam uma consulta e um erro."""
    nomes = list(regra.get('properties', {}))
    return '{%s%s}' % (', '.join(nomes[:6]), ', ...' if len(nomes) > 6 else '') if nomes else '{...}'


def _nome_do_tipo(variantes):
    valores, tipos = [], []
    for regra, raiz in variantes:
        if regra.get('type') == 'null':  # apagar: definir_campo com "null"
            continue
        if 'const' in regra or 'enum' in regra:
            valores += [str(v) for v in regra.get('enum', [regra.get('const')])]
            continue
        tipo = regra.get('type')
        if tipo == 'array':
            itens = _itens([(regra, raiz)])
            tipos.append('lista de %s' % (_nome_do_tipo(itens) if itens else 'valores'))
        elif tipo == 'object' or 'properties' in regra:
            tipos.append(_chaves(regra))
        else:
            nome = {'string': 'texto', 'number': 'número', 'integer': 'inteiro', 'boolean': 'sim/não'}.get(tipo, 'valor')
            if 'minimum' in regra and 'maximum' in regra and regra['maximum'] < 100000:
                nome += ' %s..%s' % (regra['minimum'], regra['maximum'])
            if '#' in str(regra.get('pattern', '')):
                nome = 'cor #rrggbb'
            tipos.append(nome)
    if valores:
        tipos.insert(0, '|'.join(dict.fromkeys(valores)))
    return ' ou '.join(dict.fromkeys(tipos)) or 'valor'


def _listar(variantes):
    exigidos = [set(r.get('required', [])) for r, _ in _objetos(variantes)]
    sempre = set.intersection(*exigidos) if exigidos else set()
    linhas = []
    for nome, sub in filhos(variantes).items():
        if nome in FIXOS:
            continue
        linhas.append((nome + ('*' if nome in sempre else ''), _nome_do_tipo(sub)))
    texto = '\n'.join('- %s: %s' % l for l in linhas)
    if len(texto) > _MAXIMO:  # muitas opções: encurta os valores, sem perder nenhum nome
        sobra = max((_MAXIMO - sum(len(n) + 6 for n, _ in linhas)) // len(linhas), 8)
        texto = '\n'.join('- %s: %s' % (n, t if len(t) <= sobra else t[:sobra] + '…') for n, t in linhas)
    return texto


def _descer(variantes, partes):
    for parte in partes:
        if _e_lista(variantes) and (parte.isdigit() or parte in '+*'):
            variantes = _itens(variantes)
            continue
        campos = filhos(variantes)
        if parte not in campos and '*' not in campos:
            livres = _extras(variantes)
            if not livres:
                _erro('Não existe o campo "%s". Campos: %s.' % (parte, ', '.join(campos) or 'nenhum'))
            variantes = livres
        else:
            variantes = campos.get(parte) or campos['*']
    return variantes


# --- Layouts prontos ----------------------------------------------------------

def _presets(codigo, *args):
    b = _blocos()
    script = "import('./src/lib/deck/presets.ts').then(m => process.stdout.write(JSON.stringify(%s)))" % codigo
    try:
        saida = subprocess.run(['node', '-e', script, *args], cwd=b.PROJETO, capture_output=True, check=True, timeout=60)
    except (OSError, subprocess.SubprocessError):
        _erro('Não consegui ler os layouts do editor. Use colunas ou areas.')
    return json.loads(saida.stdout)


def layouts():
    return _presets('Object.keys(m.PRESETS)')


def _aplicar_layout(slide, nome):
    nomes = layouts()
    if nome not in nomes:
        _erro('Layout "%s" não existe. Layouts: %s.' % (nome, ', '.join(nomes)))
    blocos = [{'id': b['i'], 'type': b['T']} for b in slide['blocos']]
    if not blocos:
        _erro('O slide não tem blocos para arrumar no layout.')
    grade = _presets('m.gradeDoLayout(process.argv[1], JSON.parse(process.argv[2]), [])', nome, json.dumps(blocos))
    slide['g'] = {**grade, 'base': nome, 'rolagem': bool(grade.get('rolagem'))}


# --- Gravação -----------------------------------------------------------------

def _cabe(valor, variantes):
    b = _blocos()
    return any(b.nuwell.erro_do_esquema(valor, r, raiz, 'valor') is None for r, raiz in variantes)


def _nomes_de_cor(valor, chave):
    """"vermelho" vira #rrggbb em qualquer chave de cor, mesmo dentro de um objeto."""
    if isinstance(valor, dict):
        return {k: _nomes_de_cor(v, k) for k, v in valor.items()}
    if isinstance(valor, list):
        return [_nomes_de_cor(v, chave) for v in valor]
    if isinstance(valor, str) and any(p in chave.lower() for p in _DE_COR):
        try:
            return _blocos()._cor(valor)
        except ValueError:
            pass  # pode ser um nome de paleta ou outro formato aceito
    return valor


def _converter(valor, variantes, nome):
    b = _blocos()
    if _cabe(valor, variantes):
        return valor
    for regra, raiz in variantes:
        novo = b.converter(copy.deepcopy(valor), regra, raiz)
        if _cabe(novo, variantes):
            return novo
    valor = b._talvez_json(valor)
    colorido = _nomes_de_cor(valor, nome.rsplit('.', 1)[-1])
    if _cabe(colorido, variantes):
        return colorido
    motivo = b.nuwell.erro_do_esquema(colorido, *variantes[0], nome)
    _erro('%s: valor não aceito. Esperado: %s. %s' % (nome, _nome_do_tipo(variantes), motivo))


def _gravar(atual, partes, valor, variantes, caminho=(), padroes={}):
    """Devolve uma cópia de `atual` com `valor` no caminho; None apaga. `variantes` descreve `atual`."""
    parte, resto = partes[0], partes[1:]
    if _e_lista(variantes) and (parte.isdigit() or parte in '+*'):
        lista = list(atual or [])
        sub = _itens(variantes)
        if parte == '*':
            indices = range(len(lista))
            if not lista:
                _erro('%s está vazia: use + para acrescentar.' % '.'.join(caminho))
        elif parte == '+':
            lista.append(None)
            indices = [len(lista) - 1]
        else:
            indice = int(parte) - 1
            if not 0 <= indice <= len(lista):
                _erro('%s tem %d itens (começa em 1).' % ('.'.join(caminho), len(lista)))
            if indice == len(lista):
                lista.append(None)
            indices = [indice]
        for i in indices:
            lista[i] = _gravar(lista[i], resto, valor, sub, caminho + (parte,), padroes) if resto else \
                None if valor is None else _converter(valor, sub, '.'.join(caminho))
        return [x for x in lista if x is not None]
    if _e_lista(variantes) and not isinstance(atual, dict) and not any(r.get('properties') for r, _ in variantes):
        _erro('%s é uma lista: diga o número do item (%s.1.%s), + ou *.'
              % ('.'.join(caminho), '.'.join(caminho), parte))
    campos = filhos(variantes)
    if parte not in campos and '*' not in campos:
        sub = _extras(variantes)
        if not sub:
            _erro('Não existe o campo "%s". Campos: %s.' % (parte, ', '.join(campos) or 'nenhum'))
    else:
        sub = campos.get(parte) or campos['*']
    objeto = dict(atual) if isinstance(atual, dict) else {}
    if resto:
        objeto[parte] = _gravar(objeto.get(parte), resto, valor, sub, caminho + (parte,), padroes)
        if not isinstance(atual, dict) or parte not in atual:
            if isinstance(objeto[parte], dict):
                objeto[parte] = {**padroes.get(parte, {}), **objeto[parte]}
        if parte in _LIGAM and isinstance(objeto[parte], dict) and valor is not None and resto != ['ativo'] \
                and 'ativo' in filhos(sub):
            objeto[parte].setdefault('ativo', True)
        if objeto[parte] in ({}, []) and valor is None:
            del objeto[parte]
    elif valor is None:
        objeto.pop(parte, None)
    else:
        objeto[parte] = _converter(valor, sub, '.'.join(caminho + (parte,)))
        if isinstance(objeto[parte], dict):
            objeto[parte] = {**padroes.get(parte, {}), **objeto[parte]}
    return objeto


def _completar_alvos(d):
    """Anotação de equação: o trecho basta, as posições saem do LaTeX."""
    documento = d.get('anotacoesEquacao')
    for alvo in documento.get('alvos', []) if isinstance(documento, dict) else []:
        sel = alvo.get('seletor') if isinstance(alvo, dict) else None
        if isinstance(sel, dict) and sel.get('tipo') in ('trecho', 'matriz') and sel.get('latex') and 'inicio' not in sel:
            inicio = d.get('latex', '').find(sel['latex'])
            if inicio >= 0:
                sel.update(inicio=inicio, fim=inicio + len(sel['latex']))


def _definir_na_aula(projeto, partes, valor):
    partes[0] = _APELIDOS_AULA.get(partes[0], partes[0])
    if partes[0] in ('cfg', 'ap', 'm'):
        partes = partes[1:]
    if not partes:
        _erro('Informe o campo da aula, como cfg.tema ou margem.')
    nome = partes[0]
    if nome in ('t', 'sw', 'sh'):
        grupo, atual = None, projeto.cabecalho
    else:
        props = _blocos().RAMOS[None]['properties']
        grupo = 'cfg' if nome in _cfg_fora_do_esquema() else \
            next((g for g in ('cfg', 'ap', 'm') if nome in filhos(_variantes(props[g], _blocos().ESQUEMA))), None)
        if not grupo:
            _erro('Não existe o campo "%s" na aula. Campos: %s.' % (nome, ', '.join(filhos(raiz_de('aula')))))
        atual = projeto.cabecalho.get(grupo) or {}
    novo = _gravar(atual, partes, valor, raiz_de('aula'))
    if grupo is None:
        projeto.cabecalho = novo
        for chave, padrao in (('sw', 1920), ('sh', 1080)):  # só existem juntos
            if nome in ('sw', 'sh') and valor is not None:
                projeto.cabecalho.setdefault(chave, padrao)
    elif novo:
        projeto.cabecalho = {**projeto.cabecalho, grupo: novo}
    else:
        projeto.cabecalho = {k: v for k, v in projeto.cabecalho.items() if k != grupo}


def _definir_no_slide(projeto, slide, partes, valor):
    if partes[0] == 'layout':
        _aplicar_layout(slide, str(valor))
        return
    if partes[0] in ('d', 'config'):
        partes = partes[1:]
    na_grade = partes[0] == 'g' or partes[0] == 'grade' or partes[0] in _GRADE
    if partes[0] in ('g', 'grade') and len(partes) > 1:
        partes = partes[1:]
    elif partes[0] == 'grade':
        partes = ['areas']
    if partes == ['colunas'] and valor is not None:  # redistribui os blocos
        projeto._ajustar_grade(slide, {'colunas': _blocos()._talvez_json(valor)})
        return
    chave = 'g' if na_grade else 'd'
    slide[chave] = _gravar(slide[chave], partes, valor, raiz_de('slide'), padroes=_PADROES)
    fundo = slide['d'].get('fundo')
    if partes[0] == 'fundo' and isinstance(fundo, dict):
        dinamico = fundo.get('dinamico')
        if isinstance(dinamico, dict) and 'cores' in dinamico:
            if partes[1:] == ['dinamico', 'paleta'] and valor != 'custom':
                dinamico.pop('cores')
            elif 'cores' in partes or 'paleta' not in dinamico:
                dinamico['paleta'] = 'custom'
    if partes[0] == 'fundo' and len(partes) > 1 and partes[1] in ('cor', 'imagem') and valor is not None:
        fundo['tipo'] = partes[1]


def _definir_no_bloco(projeto, bloco, partes, valor):
    if partes[0] in ('d', 'dados'):
        partes = partes[1:]
    if not partes:
        _erro('Informe o campo do bloco.')
    raiz = raiz_de(bloco['T'])
    if partes[0] in ('aparencia', 'pos', 'pinned', 'grupo', 'abreEspaco'):
        novo = _gravar({k: bloco[k] for k in ('aparencia', 'pos', 'pinned', 'grupo', 'abreEspaco') if k in bloco}, partes, valor, raiz)
        for chave in ('aparencia', 'pos', 'pinned', 'grupo', 'abreEspaco'):
            if novo.get(chave) in (None, {}):
                bloco.pop(chave, None)
            else:
                bloco[chave] = novo[chave]
        return
    bloco['d'] = _gravar(bloco['d'], partes, valor, raiz)
    if bloco['T'] == 'equacao':
        _completar_alvos(bloco['d'])


def _sem_prefixo(partes, alvo):
    """"slide.fundo" e "tabela.grafico" valem "fundo" e "grafico"; titulo.titulo continua sendo o campo."""
    return partes[1:] if partes[:1] == [alvo] and alvo not in filhos(raiz_de(alvo)) else partes


def _completar_documento(valor, latex):
    """Ids e posições das anotações que o modelo não precisa calcular."""
    if not isinstance(valor, dict):
        return valor
    valor.setdefault('estilo', 'chamadas')
    valor.setdefault('comentarios', [])
    for grupo, letra in (('alvos', 'a'), ('comentarios', 'c'), ('marcas', 'm')):
        itens = valor.get(grupo)
        for n, item in enumerate(itens if isinstance(itens, list) else [], 1):
            if isinstance(item, dict):
                item.setdefault('id', '%s%d' % (letra, n))
                if grupo != 'alvos' and valor.get('alvos'):
                    item.setdefault('alvo', valor['alvos'][0].get('id', 'a1'))
    for alvo in valor.get('alvos') or []:
        sel = alvo.get('seletor') if isinstance(alvo, dict) else None
        if isinstance(sel, dict) and sel.get('latex'):
            sel.setdefault('tipo', 'trecho')
            inicio = latex.find(sel['latex'])
            if inicio >= 0 and sel['tipo'] in ('trecho', 'matriz'):
                sel.update(inicio=inicio, fim=inicio + len(sel['latex']))
    return valor


def executar(projeto, nome, args):
    b = _blocos()
    alvo = str(args['alvo']).strip()
    apelido = b.APELIDOS.get(alvo.lower(), alvo.lower())
    partes = [p for p in str(args.get('campo') or '').replace('[', '.').replace(']', '').split('.') if p]

    numero = re.fullmatch(r'slide\s*(\d+)', apelido)
    if numero or any(s['i'] == alvo for s in projeto.slides):  # o slide pelo id ou número
        args = {**args, 'slide': numero[1] if numero else alvo}
        apelido = 'slide'
    if apelido in ('slide', 'aula', *b.TIPOS):
        partes = _sem_prefixo(partes, apelido)

    if nome == 'ver_campos':
        if apelido not in ('aula', 'slide') and apelido not in b.TIPOS:
            apelido = projeto._bloco(alvo)[1]['T']
        if partes[:1] in (['d'], ['dados']):
            partes = partes[1:]
        variantes = _descer(raiz_de(apelido), partes)
        onde = '.'.join([apelido] + partes)
        if not filhos(variantes):
            return '%s: %s. Grave com definir_campo.' % (onde, _nome_do_tipo(variantes))
        texto = '%s%s (* obrigatório; {...} abre com campo):\n%s' % (
            onde, ' (lista: use número, + ou *)' if _e_lista(variantes) else '', _listar(variantes))
        if apelido == 'slide' and not partes:
            texto += '\n- layout: %s (arruma os blocos num layout pronto)' % '|'.join(layouts())
        return texto

    if 'valor' not in args:
        _erro('Informe valor (use "null" para apagar).')
    if not partes:
        _erro('Informe o campo, como grafico.tipo. Veja ver_campos.')
    valor = args['valor']
    if isinstance(valor, str) and valor.strip() == 'null':
        valor = None
    if valor is not None and partes[-1] in b.CAMPOS_DE_ARQUIVO:
        projeto._conferir_arquivos({partes[-1]: valor}, alvo)
    elif valor is not None:
        projeto._conferir_arquivos(b._talvez_json(valor), '.'.join(partes))

    if apelido == 'aula':
        _definir_na_aula(projeto, partes, valor)
        return 'Aula: %s definido.' % '.'.join(partes)
    if apelido in ('slide', 'todos'):
        slides = list(projeto.slides) if apelido == 'todos' else [projeto._slide(args.get('slide'))]
        if not slides:
            projeto._slide()
        for slide in slides:
            _definir_no_slide(projeto, slide, list(partes), copy.deepcopy(valor))
        return '%s: %s definido.' % ('Todos os slides' if apelido == 'todos' else 'Slide %s' % slides[0]['i'],
                                    '.'.join(partes))
    bloco = projeto._bloco(alvo, args.get('slide'))[1]
    partes = _sem_prefixo(partes, bloco['T'])
    if bloco['T'] == 'equacao' and partes == ['anotacoesEquacao']:
        valor = _completar_documento(b._talvez_json(valor), bloco['d'].get('latex', ''))
    _definir_no_bloco(projeto, bloco, partes, valor)
    return 'Bloco %s: %s definido.' % (bloco['i'], '.'.join(partes))
