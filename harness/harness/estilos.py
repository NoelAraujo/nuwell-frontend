"""Comandos de estilo, gerados do formato do Nuwell: um por tipo de bloco, mais os gerais.

Estilo é o que muda a aparência ou o comportamento sem reescrever conteúdo. Texto livre fica de fora:
entram opções fixas, sim/não, números e cores.
"""

# Campos que são conteúdo ou identidade, mesmo tendo opções fixas ou sendo números.
CONTEUDO = {'atividade': {'modalidade', 'indiceCorreto'}, 'figura': {'tipo'}, 'fonte': {'formato'},
            'titulo': {'tipoVisual'},
            'equacao': {'deducao'},  # tem passos obrigatórios
            'artigo': {'passoInicial'}}
# Ajustes que só existem junto de um arquivo ou de um modelo já montado.
PRECISA_DE_MAIS = {'poster_proporcao', 'figuraModelo_dimensao', 'figuraTikz_tikzMotor'}
# Texto livre que é aparência.
TEXTO_DE_ESTILO = ('cor', 'paleta', 'palette', 'marcador')
# Grupos cujos ajustes só aparecem quando ligados.
COM_ATIVO = ('mapaCalor', 'grafico', 'heatmap')
EM_INGLES = {'esquerda': 'left', 'centro': 'center', 'direita': 'right', 'justificado': 'justify',
             'topo': 'top', 'base': 'bottom', 'meio': 'center'}


def funcao(nome, descricao, parametros=None, obrigatorios=()):
    """A descrição de uma ferramenta no formato que o modelo recebe."""
    return {'type': 'function', 'function': {'name': nome, 'description': descricao, 'parameters': {
        'type': 'object', 'properties': parametros or {}, 'required': list(obrigatorios)}}}


def _parametro(nome, regra):
    """O parâmetro de ferramenta para um campo, ou None se ele não for de estilo."""
    if 'enum' in regra:  # "custom" exige outros campos junto
        return {'type': 'string', 'enum': [str(v) for v in regra['enum'] if v != 'custom']}
    tipo = regra.get('type')
    if tipo == 'boolean':
        return {'type': tipo}
    if tipo in ('number', 'integer'):
        faixa = {k: regra[k] for k in ('minimum', 'maximum') if k in regra}
        return {'type': tipo, **faixa}
    if tipo == 'string' and any(p in nome.lower() for p in TEXTO_DE_ESTILO):
        return {'type': 'string'}
    return None


def _campos(tipo, propriedades):
    """nome do parâmetro -> (caminho no bloco, parâmetro)."""
    campos = {}
    for nome, regra in propriedades.items():
        if nome in CONTEUDO.get(tipo, ()):
            continue
        for filho, sub in regra.get('properties', {}).items():
            parametro = _parametro(filho, sub)
            if parametro:
                campos['%s_%s' % (nome, filho)] = ((nome, filho), parametro)
        parametro = _parametro(nome, regra)
        if parametro:
            campos[nome] = ((nome,), parametro)
    return {n: c for n, c in campos.items() if n not in PRECISA_DE_MAIS}


def dos_blocos(ramos, tipos):
    """tipo -> campos de estilo."""
    achados = {t: _campos(t, ramos[t]['properties']['d']['properties']) for t in sorted(tipos)}
    return {t: c for t, c in achados.items() if c}


def ferramentas(por_tipo):
    lista = [funcao('estilo_' + tipo, 'Muda o visual de um bloco %s que já existe. Informe só o que mudar.' % tipo,
                {'bloco': {'type': 'string'}, **{n: p for n, (_, p) in campos.items()}}, ['bloco'])
             for tipo, campos in por_tipo.items()]
    s = {'type': 'string'}
    n = {'type': 'number'}
    opcoes = lambda *v: {'type': 'string', 'enum': list(v)}
    return lista + [
        funcao('aparencia_bloco', 'Borda, alinhamento, cor secundária e espaço interno de um bloco.',
           {'bloco': s, 'borda': {**s, 'description': 'cor da borda'}, 'cor_secundaria': s,
            'alinhamento': opcoes('esquerda', 'centro', 'direita', 'justificado'),
            'alinhamento_vertical': opcoes('topo', 'centro', 'base'),
            'espaco': {**n, 'description': '0 a 2'}}, ['bloco']),
        funcao('fundo_do_slide', 'Cor ou efeito do fundo do slide inteiro.',
           {'cor': s, 'opacidade': {**n, 'description': '0 a 1'}, 'desfoque': {**n, 'description': '0 a 16'},
            'texto': opcoes('auto', 'claro', 'escuro')}, []),
        funcao('animacao_do_slide', 'Como os itens do slide aparecem.',
           {'modo': opcoes('static', 'reveal', 'spotlight'),
            'entrada': opcoes('fade', 'blur-dim', 'slide-up', 'slide-left', 'zoom', 'box', 'neon', 'underline'),
            'destaque': opcoes('box', 'neon-box', 'dashed-box', 'minimalist', 'professional', 'soft', 'underline', 'bold'),
            'velocidade': {**n, 'description': '0.5 a 2'}}, []),
        funcao('texto_do_slide', 'Tamanho das letras e respiro do slide.',
           {'escala': {**n, 'description': '1 é o normal; 0.5 a 5'},
            'espacamento': opcoes('normal', 'compact', 'airy')}, []),
        funcao('aparencia_da_aula', 'Visual da apresentação inteira.',
           {'cor_de_destaque': s, 'escala_do_conteudo': {**n, 'description': '0.5 a 5'},
            'cantos_arredondados': {**n, 'description': '0 a 3'},
            'espaco_entre_blocos': {**n, 'description': '0 a 4'}, 'margem': {**n, 'description': '0 a 6'}}, []),
    ]
