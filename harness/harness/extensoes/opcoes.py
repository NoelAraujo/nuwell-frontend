"""Consulta o catálogo de propriedades editáveis e liga o gráfico de uma equação."""
import re

from .. import estilos

PALAVRAS = (r'\b(?:op[cç]\w*|gr[aá]fico|possibilidades|quais\s+(?:op[cç]|pode|podes|posso)|'
            r'pode(?:m)?\s+(?:editar|mudar|configurar)|o\s+que\s+(?:posso|pode|da\s+para))\b')
TIPOS = ()
_S = {'type': 'string'}
_PARADAS = {
    'a', 'o', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos',
    'nas', 'para', 'por', 'com', 'sem', 'que', 'quais', 'qual', 'pode', 'podem', 'posso', 'poder', 'ser',
    'sao', 'e', 'ou', 'opcao', 'opcoes', 'editar', 'editada', 'editadas', 'mudar', 'mude', 'alterar',
    'configurar', 'configuracao', 'configuracoes', 'propriedade', 'propriedades', 'existe', 'existem',
}

FERRAMENTAS = [
    estilos.funcao('procurar_opcoes',
                   'Procura no catálogo quais propriedades editáveis existem para um bloco ou para a aula '
                   '(ex.: gráfico da equação, eixos, cores, animação). Devolve rótulo, caminho e valores; use '
                   'definir_campo para gravar. Refine a consulta se aparecerem muitas opções.',
                   {'consulta': _S, 'bloco': _S}, ['consulta']),
    estilos.funcao('grafico_da_equacao',
                   'Liga ou desliga o gráfico de um bloco de equação. As opções do gráfico estão em '
                   'procurar_opcoes(bloco="equacao").',
                   {'bloco': _S, 'ligar': {'type': 'boolean'}}, ['bloco']),
]


def _b():
    from .. import blocos
    return blocos


def _termos(consulta):
    texto = _b()._simples(str(consulta or ''))
    if texto.strip() in ('', '*', 'todas', 'todos', 'tudo'):
        return []
    palavras = []
    for palavra in re.findall(r'[a-z0-9]+', texto):
        if palavra in _PARADAS or len(palavra) <= 1:
            continue
        if palavra == 'cores':
            palavra = 'cor'
        elif palavra.endswith('s') and len(palavra) > 4:
            palavra = palavra[:-1]
        palavras.append(palavra)
    return list(dict.fromkeys(palavras))


def _texto_da_opcao(opcao):
    b = _b()
    partes = [str(opcao.get('rotulo') or ''), str(opcao.get('onde') or ''), str(opcao.get('caminho') or '')]
    partes += [str(item) for item in (opcao.get('sinonimos') or [])]
    valores = opcao.get('valores')
    if isinstance(valores, dict):
        partes += [str(valor) for valor in valores.values()]
    return b._simples(' '.join(partes))


def _tipo_do_filtro(projeto, alvo):
    if not alvo or str(alvo).strip() in ('*', 'todos', 'todas'):
        return None
    b = _b()
    nome = b._simples(str(alvo)).strip()
    if nome in ('aula', 'apresentacao', 'deck'):
        return 'aula'
    tipo = b.APELIDOS.get(nome, nome)
    if tipo in b.TIPOS:
        return tipo
    if tipo in ('quiz',) or tipo in b.MODALIDADES:
        return 'atividade'
    _, bloco = projeto._bloco(str(alvo))
    return bloco['T']


def _caminho_curto(caminho):
    texto = str(caminho or '')
    return texto[6:] if texto.startswith('dados.') else texto


def _valores(opcao):
    if opcao.get('tipo') == 'escolha' and isinstance(opcao.get('valores'), dict):
        vistos = []
        for valor in opcao['valores'].values():
            valor = str(valor)
            if valor not in vistos:
                vistos.append(valor)
        return 'valores: ' + ', '.join(vistos[:8]) + ('…' if len(vistos) > 8 else '')
    if opcao.get('tipo') == 'numero':
        if 'minimo' in opcao and 'maximo' in opcao:
            return 'número %s..%s' % (opcao['minimo'], opcao['maximo'])
    return ''


def _agrupar(opcoes):
    grupos = {}
    for opcao in opcoes:
        grupos.setdefault(str(opcao.get('onde') or 'Outras'), []).append(opcao)
    return grupos


def _listar_opcoes(opcoes):
    linhas = []
    for onde, grupo in sorted(_agrupar(opcoes).items()):
        linhas.append('%s:' % onde)
        for opcao in grupo:
            extra = _valores(opcao)
            linhas.append('- %s — %s%s' % (opcao.get('rotulo'), _caminho_curto(opcao.get('caminho')),
                                             (' (%s)' % extra) if extra else ''))
    return '\n'.join(linhas)


def _resumir_opcoes(opcoes, rotulo):
    linhas = ['%s (%d opções). Refine a consulta para ver caminhos e valores.' % (rotulo, len(opcoes))]
    for onde, grupo in sorted(_agrupar(opcoes).items()):
        nomes = []
        for opcao in grupo:
            nome = str(opcao.get('rotulo') or '')
            if nome and nome not in nomes:
                nomes.append(nome)
        amostra = ', '.join(nomes[:6])
        linhas.append('- %s (%d): %s%s' % (onde, len(grupo), amostra, '…' if len(nomes) > 6 else ''))
    linhas.append('Exemplos de consulta: "cor", "eixos", "paleta", "animação", "legenda".')
    return '\n'.join(linhas)


def _procurar(projeto, args):
    from ..catalogo import OPCOES
    consulta = str(args.get('consulta') or '')
    filtro = _tipo_do_filtro(projeto, args.get('bloco'))
    termos = _termos(consulta)
    candidatas = []
    for opcao in OPCOES:
        if filtro == 'aula':
            if opcao.get('escopo') != 'aula':
                continue
        elif filtro:
            if opcao.get('bloco') != filtro:
                continue
        if termos and not all(termo in _texto_da_opcao(opcao) for termo in termos):
            continue
        candidatas.append(opcao)
    unicas = {}
    for opcao in candidatas:
        caminho = opcao.get('caminho')
        if caminho and caminho not in unicas:
            unicas[caminho] = opcao
    opcoes = list(unicas.values())
    if not opcoes:
        onde = (' para %s' % filtro) if filtro else ''
        return 'Nenhuma opção encontrada%s para "%s". Tente uma consulta mais curta ou outro bloco.' % (onde, consulta)
    rotulo = 'Opções editáveis%s' % ((' de %s' % filtro) if filtro else '')
    if len(opcoes) > 25 or not termos:
        return _resumir_opcoes(opcoes, rotulo)
    return _listar_opcoes(opcoes)


def executar(projeto, nome, args):
    if nome == 'procurar_opcoes':
        return _procurar(projeto, args)
    if nome != 'grafico_da_equacao':
        raise ValueError('Ferramenta desconhecida.')
    bloco = projeto._bloco(args['bloco'], args.get('slide'))[1]
    if bloco.get('T') != 'equacao':
        raise ValueError('O bloco %s é %s, não uma equação.' % (bloco.get('i'), bloco.get('T')))
    ligar = args.get('ligar', True)
    if isinstance(ligar, str):
        ligar = ligar.strip().lower() not in ('false', '0', 'nao', 'não', 'off')
    dados = bloco.setdefault('d', {})
    grafico = dados.get('grafico')
    if not isinstance(grafico, dict):
        grafico = {}
    grafico['ativo'] = bool(ligar)
    if ligar:
        heatmap = dados.get('heatmap')
        if isinstance(heatmap, dict):
            heatmap['ativo'] = False
    dados['grafico'] = grafico
    return 'Gráfico %s na equação %s.' % ('ligado' if ligar else 'desligado', bloco.get('i'))
